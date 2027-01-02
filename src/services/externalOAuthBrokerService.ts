import crypto from 'node:crypto';
import { SECURITY_PLANE_CONFIG_DEFAULTS } from '#src/constants/configDefaults';
import { HTTP_STATUS } from '#src/constants/httpStatus';
import { SECURITY_AUDIT_EVENTS, SECURITY_AUDIT_SEVERITIES } from '#src/constants/security';
import { MS_PER_SECOND } from '#src/constants/time';
import { generateOpaqueToken } from '#src/crypto/tokenUtils';
import { SecurityDomainError } from '#src/errors/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import {
  EXTERNAL_DEVICE_POLL_STATUSES, OAUTH_BROKER_CONSTANTS, OAUTH_DEVICE_POLL_ERRORS, OAUTH_GRANT_TYPES,
  buildBrokerError, readBrokerNum, readBrokerStr,
  type ExchangePkceCodeInput, type ExternalDeviceCodeStartResult, type ExternalDevicePollResult, type ExternalOAuthHttpClient,
  type ExternalOAuthProviderConfig, type PkceAuthStartResult, type PollExternalDeviceCodeInput,
  type StartExternalDeviceCodeInput, type StartPkceAuthInput,
} from './externalOAuthBrokerTypes.ts';
import type { OAuthVaultService } from './oauthVaultService.ts';
import type { OAuthVaultStatus } from './serviceHelpers.ts';
import { validateOutboundUrl } from './ssrfAllowlist.ts';

/** Provider-agnostic external OAuth2 (PKCE) & RFC-8628 device-code broker with SSRF allowlist and KMS custody. */
export class ExternalOAuthBrokerService {
  private readonly vaultService: OAuthVaultService;
  private readonly store: DynamoDocumentStore;
  private readonly httpClient: ExternalOAuthHttpClient;
  private readonly providers: ReadonlyMap<string, ExternalOAuthProviderConfig>;
  private readonly nowEpochSec: () => number;
  private readonly emitAudit: (record: SecurityAuditRecord) => void;

  constructor(
    vaultService: OAuthVaultService, store: DynamoDocumentStore, httpClient: ExternalOAuthHttpClient,
    providers: ReadonlyMap<string, ExternalOAuthProviderConfig>, nowEpochSec: () => number, emitAudit: (record: SecurityAuditRecord) => void,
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
    const [state, codeVerifier] = [generateOpaqueToken(24), generateOpaqueToken(32)];
    const expiresAtEpochSec = this.nowEpochSec() + SECURITY_PLANE_CONFIG_DEFAULTS.deviceCodeTtlSec;
    const scope = (input.scopes?.length ? input.scopes : provider.defaultScopes).join(' ');

    await this.store.putItem({
      pk: `${OAUTH_BROKER_CONSTANTS.PKCE_PREFIX}${state}`, sk: OAUTH_BROKER_CONSTANTS.META_SK, ttl: expiresAtEpochSec,
      userId: input.userId, providerId: provider.providerId, codeVerifier, redirectUri: input.redirectUri, expiresAtEpochSec,
    });

    const authUrl = new URL(validated.href);
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier, 'utf8').digest('base64url');
    const params: Record<string, string> = {
      response_type: OAUTH_BROKER_CONSTANTS.RESPONSE_TYPE_CODE, client_id: provider.clientId, redirect_uri: input.redirectUri,
      scope, state, code_challenge: codeChallenge, code_challenge_method: OAUTH_BROKER_CONSTANTS.CHALLENGE_METHOD_S256,
    };
    for (const [k, v] of Object.entries(params)) authUrl.searchParams.set(k, v);
    return { providerId: provider.providerId, authorizationUrl: authUrl.href, state, expiresAtEpochSec };
  }

  async exchangePkceCode(input: ExchangePkceCodeInput): Promise<OAuthVaultStatus> {
    const provider = this.requireProvider(input.providerId);
    const pk = `${OAUTH_BROKER_CONSTANTS.PKCE_PREFIX}${input.state}`;
    const session = await this.store.getItem(pk, OAUTH_BROKER_CONSTANTS.META_SK, true);
    if (!session) throw buildBrokerError('OAUTH_STATE_INVALID');
    await this.store.deleteItem(pk, OAUTH_BROKER_CONSTANTS.META_SK);

    const codeVerifier = readBrokerStr(session, 'codeVerifier');
    const expiresAt = readBrokerNum(session, 'expiresAtEpochSec') ?? 0;
    if (readBrokerStr(session, 'userId') !== input.userId || readBrokerStr(session, 'providerId') !== provider.providerId || readBrokerStr(session, 'redirectUri') !== input.redirectUri || !codeVerifier || expiresAt <= this.nowEpochSec()) {
      throw buildBrokerError('OAUTH_STATE_MISMATCH');
    }

    const tokenUrl = validateOutboundUrl(provider.tokenEndpoint, { allowedHosts: provider.allowedHosts });
    const res = await this.httpClient.postForm(tokenUrl.href, {
      grant_type: OAUTH_GRANT_TYPES.AUTHORIZATION_CODE, code: input.code, redirect_uri: input.redirectUri,
      client_id: provider.clientId, code_verifier: codeVerifier, ...(provider.clientSecret ? { client_secret: provider.clientSecret } : {}),
    });
    return this.persistTokenResponse(input.userId, provider.providerId, res.status, res.body, input.correlationId);
  }

  async startDeviceCodeFlow(input: StartExternalDeviceCodeInput): Promise<ExternalDeviceCodeStartResult> {
    const provider = this.requireProvider(input.providerId);
    if (!provider.deviceAuthorizationEndpoint) throw buildBrokerError('DEVICE_FLOW_UNSUPPORTED');
    const deviceUrl = validateOutboundUrl(provider.deviceAuthorizationEndpoint, { allowedHosts: provider.allowedHosts });
    const res = await this.httpClient.postForm(deviceUrl.href, { client_id: provider.clientId, scope: (input.scopes?.length ? input.scopes : provider.defaultScopes).join(' ') });
    if (res.status < HTTP_STATUS.OK || res.status >= 300) throw buildBrokerError('UPSTREAM_DEVICE_AUTH_FAILED');

    const [deviceCode, userCode, verificationUri] = [readBrokerStr(res.body, 'device_code'), readBrokerStr(res.body, 'user_code'), readBrokerStr(res.body, 'verification_uri')];
    if (!deviceCode || !userCode || !verificationUri) throw buildBrokerError('UPSTREAM_DEVICE_AUTH_MALFORMED');
    const verificationUriComplete = readBrokerStr(res.body, 'verification_uri_complete');
    const intervalSec = readBrokerNum(res.body, 'interval') ?? OAUTH_BROKER_CONSTANTS.DEFAULT_POLL_INTERVAL_SEC;
    const sessionId = generateOpaqueToken(24);
    const expiresAtEpochSec = this.nowEpochSec() + Math.max(OAUTH_BROKER_CONSTANTS.MIN_TOKEN_TTL_SEC, Math.floor(readBrokerNum(res.body, 'expires_in') ?? SECURITY_PLANE_CONFIG_DEFAULTS.deviceCodeTtlSec));

    await this.store.putItem({
      pk: `${OAUTH_BROKER_CONSTANTS.DEVICE_PREFIX}${sessionId}`, sk: OAUTH_BROKER_CONSTANTS.META_SK, ttl: expiresAtEpochSec,
      userId: input.userId, providerId: provider.providerId, deviceCode, intervalSec, expiresAtEpochSec,
    });
    this.emitAudit({ timestamp: new Date(this.nowEpochSec() * MS_PER_SECOND).toISOString(), correlationId: input.correlationId, eventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_STARTED, severity: SECURITY_AUDIT_SEVERITIES.INFO, details: { userId: input.userId, providerId: provider.providerId } });
    return { providerId: provider.providerId, sessionId, userCode, verificationUri, ...(verificationUriComplete ? { verificationUriComplete } : {}), expiresAtEpochSec, intervalSec };
  }

  async pollDeviceCodeFlow(input: PollExternalDeviceCodeInput): Promise<ExternalDevicePollResult> {
    const provider = this.requireProvider(input.providerId);
    const pk = `${OAUTH_BROKER_CONSTANTS.DEVICE_PREFIX}${input.sessionId}`;
    const session = await this.store.getItem(pk, OAUTH_BROKER_CONSTANTS.META_SK, true);
    if (!session) return { status: EXTERNAL_DEVICE_POLL_STATUSES.EXPIRED };

    const deviceCode = readBrokerStr(session, 'deviceCode');
    const intervalSec = readBrokerNum(session, 'intervalSec') ?? OAUTH_BROKER_CONSTANTS.DEFAULT_POLL_INTERVAL_SEC;
    if (readBrokerStr(session, 'userId') !== input.userId || readBrokerStr(session, 'providerId') !== provider.providerId || !deviceCode) throw buildBrokerError('DEVICE_SESSION_MISMATCH');
    if ((readBrokerNum(session, 'expiresAtEpochSec') ?? 0) <= this.nowEpochSec()) {
      await this.store.deleteItem(pk, OAUTH_BROKER_CONSTANTS.META_SK);
      return { status: EXTERNAL_DEVICE_POLL_STATUSES.EXPIRED };
    }

    const tokenUrl = validateOutboundUrl(provider.tokenEndpoint, { allowedHosts: provider.allowedHosts });
    const res = await this.httpClient.postForm(tokenUrl.href, {
      grant_type: OAUTH_GRANT_TYPES.DEVICE_CODE, device_code: deviceCode, client_id: provider.clientId, ...(provider.clientSecret ? { client_secret: provider.clientSecret } : {}),
    });

    const errCode = readBrokerStr(res.body, 'error');
    if (errCode === OAUTH_DEVICE_POLL_ERRORS.AUTHORIZATION_PENDING || errCode === OAUTH_DEVICE_POLL_ERRORS.SLOW_DOWN) {
      return { status: EXTERNAL_DEVICE_POLL_STATUSES.PENDING, intervalSec: errCode === OAUTH_DEVICE_POLL_ERRORS.SLOW_DOWN ? intervalSec + OAUTH_BROKER_CONSTANTS.SLOW_DOWN_INCREMENT_SEC : intervalSec };
    }
    await this.store.deleteItem(pk, OAUTH_BROKER_CONSTANTS.META_SK);
    if (errCode === OAUTH_DEVICE_POLL_ERRORS.ACCESS_DENIED) return { status: EXTERNAL_DEVICE_POLL_STATUSES.DENIED };
    if (errCode === OAUTH_DEVICE_POLL_ERRORS.EXPIRED_TOKEN) return { status: EXTERNAL_DEVICE_POLL_STATUSES.EXPIRED };
    return { status: EXTERNAL_DEVICE_POLL_STATUSES.AUTHORIZED, vaultStatus: await this.persistTokenResponse(input.userId, provider.providerId, res.status, res.body, input.correlationId) };
  }

  private async persistTokenResponse(userId: string, providerId: string, status: number, body: Record<string, unknown>, correlationId: string): Promise<OAuthVaultStatus> {
    if (status < HTTP_STATUS.OK || status >= 300) throw buildBrokerError('UPSTREAM_TOKEN_EXCHANGE_FAILED');
    const accessToken = readBrokerStr(body, 'access_token');
    const refreshToken = readBrokerStr(body, 'refresh_token') ?? accessToken;
    if (!accessToken || !refreshToken) throw buildBrokerError('UPSTREAM_TOKEN_MALFORMED');
    const expiresAtEpochSec = this.nowEpochSec() + Math.max(OAUTH_BROKER_CONSTANTS.MIN_TOKEN_TTL_SEC, Math.floor(readBrokerNum(body, 'expires_in') ?? OAUTH_BROKER_CONSTANTS.DEFAULT_TOKEN_TTL_SEC));
    return this.vaultService.storePartnerToken(userId, { provider: providerId, accessToken, refreshToken, scope: readBrokerStr(body, 'scope') ?? '', expiresAtEpochSec }, correlationId);
  }

  private requireProvider(providerId: string): ExternalOAuthProviderConfig {
    const provider = this.providers.get(providerId);
    if (!provider) throw new SecurityDomainError('Not Found', 'OAUTH_PROVIDER_NOT_FOUND', `Unknown provider: ${providerId}`, HTTP_STATUS.NOT_FOUND);
    return provider;
  }
}