import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { SecurityAuditRecord } from '../../../dist/src/index.js';
import {
  SECURITY_AUDIT_EVENTS,
  UpstreamOAuthError,
  createServices,
  handleTtlRefreshStreamController,
  mockSecurityPlaneConfig,
  redactSensitiveFields,
} from '../../../dist/src/index.js';

describe('OAuthVaultService, Middleware DI & Config Validation (RFC-001 §6.6 / §8.2)', () => {
  let nowSec: number;
  let audits: SecurityAuditRecord[];

  beforeEach(() => {
    nowSec = 1_750_200_000;
    audits = [];
  });

  it('throws TypeError for every omitted required config key (config permutation matrix)', () => {
    const full = mockSecurityPlaneConfig();
    const required = [
      'stage', 'issuer', 'audience', 'verificationUri',
      'cloudfrontDomain', 'cloudfrontKeyPairId', 'tableName', 'signingKeyId', 'vaultKeyId',
    ];

    assert.throws(() => createServices({}), TypeError);
    for (const key of required) {
      const broken = { ...full, [key]: '' };
      assert.throws(() => createServices(broken), TypeError);
    }
  });

  it('encrypts partner tokens at rest with KMS and refreshes proactively without exposing secrets', async () => {
    const services = createServices(mockSecurityPlaneConfig(), {
      nowEpochSec: () => nowSec,
      onAudit: (r) => audits.push(r),
    });
    const sut = services.oauthVaultService;

    const status = await sut.storePartnerToken(
      'user-7',
      {
        provider: 'discord',
        accessToken: 'raw-access-secret-xyz',
        refreshToken: 'raw-refresh-secret-xyz',
        scope: 'presence:write',
        expiresAtEpochSec: nowSec + 3600,
      },
      'corr-v1',
    );
    assert.equal(status.connected, true);
    assert.equal(status.refreshScheduledAtEpochSec, nowSec + 3300);

    // Stored DynamoDB record never contains plaintext tokens
    const stored = await services.store.getItem('VAULT#user-7', 'PROVIDER#discord');
    assert.ok(stored && typeof stored.encryptedPayload === 'string');
    assert.ok(!JSON.stringify(stored).includes('raw-access-secret-xyz'));
    assert.ok(!JSON.stringify(stored).includes('raw-refresh-secret-xyz'));

    const refreshed = await sut.refreshPartnerToken('user-7', 'discord', 'corr-v2');
    assert.equal(refreshed.connected, true);
    assert.ok(audits.some((a) => a.eventType === SECURITY_AUDIT_EVENTS.OAUTH_VAULT_REFRESHED));
  });

  it('never retries 429 rate limits, auto-remediates corrupt tokens, and isolates batch stream failures', async () => {
    let calls = 0;
    const services = createServices(mockSecurityPlaneConfig({ maxRefreshRetries: 3 }), {
      nowEpochSec: () => nowSec,
      onAudit: (r) => audits.push(r),
      upstreamOAuth: {
        async refreshToken(provider) {
          calls += 1;
          if (provider === 'rate-limited') throw new UpstreamOAuthError(429, 'rate_limited', 'Slow down');
          if (provider === 'corrupt') throw new UpstreamOAuthError(400, 'invalid_grant', 'Revoked');
          return { accessToken: 'ok-at', refreshToken: 'ok-rt', expiresInSec: 3600, scope: 'read' };
        },
      },
    });
    const sut = services.oauthVaultService;

    for (const provider of ['healthy', 'rate-limited', 'corrupt']) {
      await sut.storePartnerToken(
        'user-8',
        { provider, accessToken: 'a', refreshToken: 'r', scope: 'read', expiresAtEpochSec: nowSec + 1000 },
        'corr-s',
      );
    }

    const batch = await handleTtlRefreshStreamController(
      {
        correlationId: 'corr-batch',
        records: [
          { userId: 'user-8', provider: 'healthy' },
          { userId: 'user-8', provider: 'rate-limited' },
          { userId: 'user-8', provider: 'corrupt' },
        ],
      },
      services,
    );

    assert.equal(batch.refreshed, 1);
    assert.equal(batch.failed.length, 2);
    // 1 healthy + 1 rate-limited (NO retry!) + 1 corrupt (immediate remediation, NO retry!) = 3 calls
    assert.equal(calls, 3);
    assert.equal((await sut.getPartnerStatus('user-8', 'corrupt')).connected, false);
    assert.equal((await sut.getPartnerStatus('user-8', 'rate-limited')).connected, true);
  });

  it('redacts sensitive token/secret/cookie fields recursively in audit records', () => {
    const safe = redactSensitiveFields({
      userId: 'u-1',
      accessToken: 'secret-1',
      nested: { refreshToken: 'secret-2', apiKey: 'secret-3', safeField: 'ok' },
    });

    assert.equal(safe.userId, 'u-1');
    assert.equal(safe.accessToken, '[REDACTED]');
    assert.ok(safe.nested !== null && typeof safe.nested === 'object');
    const nested = safe.nested as Record<string, unknown>;
    assert.equal(nested.refreshToken, '[REDACTED]');
    assert.equal(nested.apiKey, '[REDACTED]');
    assert.equal(nested.safeField, 'ok');
  });
});
