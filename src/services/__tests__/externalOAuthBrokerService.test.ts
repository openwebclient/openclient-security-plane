import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { SecurityDomainError } from '#src/errors/index';
import type { SecurityAuditRecord } from '#src/types/event';
import { ExternalOAuthBrokerService } from '../externalOAuthBrokerService.ts';
import type { ExternalOAuthHttpClient, ExternalOAuthProviderConfig } from '../externalOAuthBrokerTypes.ts';
import { createServices } from '../index.ts';

const PROVIDER: ExternalOAuthProviderConfig = {
  providerId: 'live-stream-a',
  authorizeEndpoint: 'https://id.example-live.net/oauth2/authorize',
  tokenEndpoint: 'https://id.example-live.net/oauth2/token',
  deviceAuthorizationEndpoint: 'https://id.example-live.net/oauth2/device',
  allowedHosts: ['id.example-live.net'],
  clientId: 'client-123',
  clientSecret: 'super-secret-client-key',
  defaultScopes: ['chat:read', 'user:read:email'],
};

describe('ExternalOAuthBrokerService', () => {
  let nowSec: number;
  let audits: SecurityAuditRecord[];

  beforeEach(() => {
    nowSec = 1_750_300_000;
    audits = [];
  });

  it('completes PKCE authorization and stores tokens KMS-encrypted without replay', async () => {
    const services = createServices(mockSecurityPlaneConfig(), { nowEpochSec: () => nowSec, onAudit: (r) => audits.push(r) });
    const posted: Array<{ url: string; formBody: Readonly<Record<string, string>> }> = [];
    const httpClient: ExternalOAuthHttpClient = {
      async postForm(url, formBody) {
        posted.push({ url, formBody });
        return { status: 200, body: { access_token: 'ext-at-1', refresh_token: 'ext-rt-1', expires_in: 3600, scope: 'chat:read' } };
      },
    };
    const broker = new ExternalOAuthBrokerService(
      services.oauthVaultService, services.store, httpClient,
      new Map([[PROVIDER.providerId, PROVIDER]]), () => nowSec, services.emitAudit,
    );

    const started = await broker.startPkceAuthorization({
      userId: 'user-1', providerId: 'live-stream-a',
      redirectUri: 'https://app.openclient.local/callback', correlationId: 'corr-pkce-1',
    });
    const authUrl = new URL(started.authorizationUrl);
    assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(authUrl.searchParams.get('code_challenge'));

    const vaultStatus = await broker.exchangePkceCode({
      userId: 'user-1', providerId: 'live-stream-a', state: started.state,
      code: 'auth-code-99', redirectUri: 'https://app.openclient.local/callback', correlationId: 'corr-pkce-2',
    });
    assert.equal(vaultStatus.connected, true);
    assert.equal(posted[0]?.url, PROVIDER.tokenEndpoint);
    assert.equal(posted[0]?.formBody['grant_type'], 'authorization_code');
    assert.ok(posted[0]?.formBody['code_verifier']);

    await assert.rejects(
      () => broker.exchangePkceCode({
        userId: 'user-1', providerId: 'live-stream-a', state: started.state,
        code: 'auth-code-99', redirectUri: 'https://app.openclient.local/callback', correlationId: 'corr-pkce-replay',
      }),
      (err: unknown) => err instanceof SecurityDomainError && err.errorCode === 'OAUTH_STATE_INVALID',
    );
  });

  it('handles RFC-8628 device code flow pending -> authorized and blocks SSRF endpoints', async () => {
    const services = createServices(mockSecurityPlaneConfig(), { nowEpochSec: () => nowSec, onAudit: (r) => audits.push(r) });
    let pollCount = 0;
    const httpClient: ExternalOAuthHttpClient = {
      async postForm(url) {
        if (url === PROVIDER.deviceAuthorizationEndpoint) {
          return {
            status: 200,
            body: { device_code: 'server-only-device-code', user_code: 'ABCD-EFGH', verification_uri: 'https://id.example-live.net/activate', expires_in: 600, interval: 5 },
          };
        }
        pollCount += 1;
        if (pollCount === 1) return { status: 400, body: { error: 'authorization_pending' } };
        return { status: 200, body: { access_token: 'tv-at-1', refresh_token: 'tv-rt-1', expires_in: 1800, scope: 'chat:read' } };
      },
    };
    const ssrfProvider: ExternalOAuthProviderConfig = { ...PROVIDER, providerId: 'ssrf-evil', tokenEndpoint: 'https://169.254.169.254/latest/meta-data/' };
    const broker = new ExternalOAuthBrokerService(
      services.oauthVaultService, services.store, httpClient,
      new Map([[PROVIDER.providerId, PROVIDER], [ssrfProvider.providerId, ssrfProvider]]), () => nowSec, services.emitAudit,
    );

    const start = await broker.startDeviceCodeFlow({ userId: 'tv-user-1', providerId: 'live-stream-a', correlationId: 'corr-dev-1' });
    assert.equal(start.userCode, 'ABCD-EFGH');
    assert.ok(!JSON.stringify(start).includes('server-only-device-code'));

    const pending = await broker.pollDeviceCodeFlow({ userId: 'tv-user-1', providerId: 'live-stream-a', sessionId: start.sessionId, correlationId: 'corr-dev-2' });
    assert.equal(pending.status, 'PENDING');

    const authorized = await broker.pollDeviceCodeFlow({ userId: 'tv-user-1', providerId: 'live-stream-a', sessionId: start.sessionId, correlationId: 'corr-dev-3' });
    assert.equal(authorized.status, 'AUTHORIZED');
    assert.equal(authorized.vaultStatus?.connected, true);
    assert.ok(audits.some((a) => a.eventType === 'SECURITY_OAUTH_VAULT_STORED'));

    const ssrfStart = await broker.startPkceAuthorization({ userId: 'tv-user-1', providerId: 'ssrf-evil', redirectUri: 'https://app.openclient.local/cb', correlationId: 'corr-ssrf-1' });
    await assert.rejects(
      () => broker.exchangePkceCode({ userId: 'tv-user-1', providerId: 'ssrf-evil', state: ssrfStart.state, code: 'c1', redirectUri: 'https://app.openclient.local/cb', correlationId: 'corr-ssrf-2' }),
      (err: unknown) => err instanceof SecurityDomainError && err.errorCode === 'SSRF_PRIVATE_IP_BLOCKED',
    );
  });
});
