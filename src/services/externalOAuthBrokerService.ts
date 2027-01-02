import crypto from 'node:crypto';
import { SECURITY_PLANE_CONFIG_DEFAULTS } from '#src/constants/configDefaults';
import { SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import { MS_PER_SECOND } from '#src/constants/time';
import { generateOpaqueToken } from '#src/crypto/tokenUtils';
import { SecurityDomainError } from '#src/errors/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import type {
  ExchangePkceCodeInput,
  ExternalDeviceCodeStartResult,
  ExternalDevicePollResult,
  ExternalOAuthHttpClient,
  ExternalOAuthProviderConfig,
  PkceAuthStartResult,
  PollExternalDeviceCodeInput,
  StartExternalDeviceCodeInput,
  StartPkceAuthInput,
} from './externalOAuthBrokerTypes.ts';
import type { OAuthVaultService } from './oauthVaultService.ts';
import type { OAuthVaultStatus } from './serviceHelpers.ts';
import { validateOutboundUrl } from './ssrfAllowlist.ts';

const PKCE_SESSION_TTL_SEC = SECURITY_PLANE_CONFIG_DEFAULTS.deviceCodeTtlSec;
const EXT_PKCE_PREFIX = 'EXT_PKCE#';
const EXT_DEVICE_PREFIX = 'EXT_DEVICE#';

function readStr(record: Record<string, unknown>, key: string): string | undefined {
  const val = record[key];
  return typeof val === 'string' && val.length > 0 ? val : undefined;
}

function readNum(record: Record<string, unknown>, key: string): number | undefined {
  const val = record[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
}

/**
 * Provider-agnostic external OAuth2 (PKCE) & RFC-8628 device-code broker with strict SSRF
 * allowlist enforcement and KMS-backed token custody via `OAuthVaultService`.
 */
export class ExternalOAuthBrokerService {
  private readonly vaultService: OAuthVaultService;
  private readonly store: DynamoDocumentStore;
  private readonly httpClient: ExternalOAuthHttpClient;
  private readonly providers: ReadonlyMap<string, ExternalOAuthProviderConfig>;
  private readonly nowEpochSec: () => number;
  private readonly emitAudit: (record: SecurityAuditRecord) => void;

  constructor(
    vaultService: OAuthVaultService,
    store: DynamoDocumentStore,
    httpClient: ExternalOAuthHttpClient,
    providers: ReadonlyMap<string, ExternalOAuthProviderConfig>,
    nowEpochSec: () => number,
    emitAudit: (record: SecurityAuditRecord) => void,
  ) {
    this.vaultService = vaultService;
    this.store = store;
    this.httpClient = httpClient;
    this.providers = providers;
    this.nowEpochSec = nowEpochSec;
    this.emitAudit = emitAudit;
  }

  async startPkceAuthorization(input: StartPkceAuthInput): Promise<PkceAuthStartResult> {
    const provider = this.requireProvider(input.providerId);
    const validated = validateOutboundUrl(provider.authorizeEndpoint, { allowedHosts: provider.allowedHosts });
    const state = generateOpaqueToken(24);
    const codeVerifier = generateOpaqueToken(32);
    const expiresAtEpochSec = this.nowEpochSec() + PKCE_SESSION_TTL_SEC;
    const scopes = (input.scopes?.length ? input.scopes : provider.defaultScopes).join(' ');

    await this.store.putItem({
      pk: `${EXT_PKCE_PREFIX}${state}`, sk: 'META', ttl: expiresAtEpochSec,
      userId: input.userId, providerId: provider.providerId, codeVerifier,
      redirectUri: input.redirectUri, expiresAtEpochSec,
    });

    const authUrl = new URL(validated.href);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('client_id', provider.clientId);
    authUrl.searchParams.set('redirect_uri', input.redirectUri);

    authUrl.searchParams.set('scope', scopes);
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('code_challenge', crypto.createHash('sha256').update(codeVerifier, 'utf8').digest('base64url'));
    authUrl.searchParams.set('code_challenge_method', 'S256');

    return { providerId: provider.providerId, authorizationUrl: authUrl.href, state, expiresAtEpochSec };
  }

  async exchangePkceCode(input: ExchangePkceCodeInput): Promise<OAuthVaultStatus> {
    const provider = this.requireProvider(input.providerId);
    const pk = `${EXT_PKCE_PREFIX}${input.state}`;
    const session = await this.store.getItem(pk, 'META', true);
    if (!session) throw new SecurityDomainError('Unauthorized', 'OAUTH_STATE_INVALID', 'PKCE state is missing or expired.', 401);

    await this.store.deleteItem(pk, 'META');
    const codeVerifier = readStr(session, 'codeVerifier');
    const expiresAt = readNum(session, 'expiresAtEpochSec') ?? 0;
    if (
      readStr(session, 'userId') !== input.userId || readStr(session, 'providerId') !== provider.providerId
      || readStr(session, 'redirectUri') !== input.redirectUri || !codeVerifier || expiresAt <= this.nowEpochSec()
    ) {
      throw new SecurityDomainError('Unauthorized', 'OAUTH_STATE_MISMATCH', 'PKCE state validation failed.', 401);
    }

    const tokenUrl = validateOutboundUrl(provider.tokenEndpoint, { allowedHosts: provider.allowedHosts });
    const res = await this.httpClient.postForm(tokenUrl.href, {
      grant_type: 'authorization_code', code: input.code, redirect_uri: input.redirectUri,
      client_id: provider.clientId, code_verifier: codeVerifier,
      ...(provider.clientSecret ? { client_secret: provider.clientSecret } : {}),
    });
    return this.persistTokenResponse(input.userId, provider.providerId, res.status, res.body, input.correlationId);
  }

  async startDeviceCodeFlow(input: StartExternalDeviceCodeInput): Promise<ExternalDeviceCodeStartResult> {
    const provider = this.requireProvider(input.providerId);
    if (!provider.deviceAuthorizationEndpoint) {
      throw new SecurityDomainError('Bad Request', 'DEVICE_FLOW_UNSUPPORTED', 'Provider does not support RFC 8628.', 400);
    }

    const deviceUrl = validateOutboundUrl(provider.deviceAuthorizationEndpoint, { allowedHosts: provider.allowedHosts });
    const scopes = (input.scopes?.length ? input.scopes : provider.defaultScopes).join(' ');
    const res = await this.httpClient.postForm(deviceUrl.href, { client_id: provider.clientId, scope: scopes });
    if (res.status < 200 || res.status >= 300) {
      throw new SecurityDomainError('Bad Gateway', 'UPSTREAM_DEVICE_AUTH_FAILED', 'Upstream device auth failed.', 502);
    }

    const deviceCode = readStr(res.body, 'device_code');
    const userCode = readStr(res.body, 'user_code');
    const verificationUri = readStr(res.body, 'verification_uri');
    const verificationUriComplete = readStr(res.body, 'verification_uri_complete');
    const intervalSec = readNum(res.body, 'interval') ?? 5;
    if (!deviceCode || !userCode || !verificationUri) {
      throw new SecurityDomainError('Bad Gateway', 'UPSTREAM_DEVICE_AUTH_MALFORMED', 'Invalid RFC 8628 response.', 502);
    }

    const sessionId = generateOpaqueToken(24);
    const expiresAtEpochSec = this.nowEpochSec() + Math.max(60, Math.floor(readNum(res.body, 'expires_in') ?? SECURITY_PLANE_CONFIG_DEFAULTS.deviceCodeTtlSec));
    await this.store.putItem({
      pk: `${EXT_DEVICE_PREFIX}${sessionId}`, sk: 'META', ttl: expiresAtEpochSec,
      userId: input.userId, providerId: provider.providerId, deviceCode, intervalSec, expiresAtEpochSec,
    });
    this.emitAudit({
      timestamp: new Date(this.nowEpochSec() * MS_PER_SECOND).toISOString(), correlationId: input.correlationId,
      eventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_STARTED, severity: 'INFO',
      details: { userId: input.userId, providerId: provider.providerId },
    });

    return {
      providerId: provider.providerId, sessionId, userCode, verificationUri,
      ...(verificationUriComplete ? { verificationUriComplete } : {}), expiresAtEpochSec, intervalSec,
    };
  }

  async pollDeviceCodeFlow(input: PollExternalDeviceCodeInput): Promise<ExternalDevicePollResult> {
    const provider = this.requireProvider(input.providerId);
    const pk = `${EXT_DEVICE_PREFIX}${input.sessionId}`;
    const session = await this.store.getItem(pk, 'META', true);
    if (!session) return { status: 'EXPIRED' };

    const deviceCode = readStr(session, 'deviceCode');
    const intervalSec = readNum(session, 'intervalSec') ?? 5;
    if (readStr(session, 'userId') !== input.userId || readStr(session, 'providerId') !== provider.providerId || !deviceCode) {
      throw new SecurityDomainError('Forbidden', 'DEVICE_SESSION_MISMATCH', 'Device session ownership mismatch.', 403);
    }
    if ((readNum(session, 'expiresAtEpochSec') ?? 0) <= this.nowEpochSec()) {
      await this.store.deleteItem(pk, 'META');
      return { status: 'EXPIRED' };
    }

    const tokenUrl = validateOutboundUrl(provider.tokenEndpoint, { allowedHosts: provider.allowedHosts });
    const res = await this.httpClient.postForm(tokenUrl.href, {
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: deviceCode,
      client_id: provider.clientId, ...(provider.clientSecret ? { client_secret: provider.clientSecret } : {}),
    });

    const errCode = readStr(res.body, 'error');
    if (errCode === 'authorization_pending' || errCode === 'slow_down') {
      return { status: 'PENDING', intervalSec: errCode === 'slow_down' ? intervalSec + 5 : intervalSec };
    }
    await this.store.deleteItem(pk, 'META');
    if (errCode === 'access_denied') return { status: 'DENIED' };
    if (errCode === 'expired_token') return { status: 'EXPIRED' };

    const vaultStatus = await this.persistTokenResponse(input.userId, provider.providerId, res.status, res.body, input.correlationId);
    return { status: 'AUTHORIZED', vaultStatus };
  }

  private async persistTokenResponse(
    userId: string, providerId: string, status: number, body: Record<string, unknown>, correlationId: string,
  ): Promise<OAuthVaultStatus> {
    if (status < 200 || status >= 300) {
      throw new SecurityDomainError('Bad Gateway', 'UPSTREAM_TOKEN_EXCHANGE_FAILED', 'Token exchange failed.', 502);
    }
    const accessToken = readStr(body, 'access_token');
    const refreshToken = readStr(body, 'refresh_token') ?? accessToken;
    if (!accessToken || !refreshToken) {
      throw new SecurityDomainError('Bad Gateway', 'UPSTREAM_TOKEN_MALFORMED', 'Missing access_token in response.', 502);
    }

    return this.vaultService.storePartnerToken(
      userId,
      {
        provider: providerId, accessToken, refreshToken, scope: readStr(body, 'scope') ?? '',
        expiresAtEpochSec: this.nowEpochSec() + Math.max(60, Math.floor(readNum(body, 'expires_in') ?? 3600)),
      },
      correlationId,
    );
  }

  private requireProvider(providerId: string): ExternalOAuthProviderConfig {
    const provider = this.providers.get(providerId);
    if (!provider) throw new SecurityDomainError('Not Found', 'OAUTH_PROVIDER_NOT_FOUND', `Unknown provider: ${providerId}`, 404);
    return provider;
  }
}
