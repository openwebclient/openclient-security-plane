import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import { SecurityDomainError, UpstreamOAuthError } from '#src/errors/index';
import type { SecurityAuditRecord } from '#src/types/event';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { createServices } from '../index.ts';

describe('OAuthVaultService', () => {
  let nowSec: number;
  let audits: SecurityAuditRecord[];

  beforeEach(() => {
    nowSec = 1_750_200_000;
    audits = [];
  });

  it('throws TypeError for omitted required config keys or JWT TTL > 900s', () => {
    const full = mockSecurityPlaneConfig();
    const required: ReadonlyArray<keyof typeof full> = [
      'stage', 'issuer', 'audience', 'verificationUri',
      'cloudfrontDomain', 'cloudfrontKeyPairId', 'tableName', 'signingKeyId', 'vaultKeyId',
    ];

    assert.throws(() => createServices({}), TypeError);
    for (const key of required) {
      assert.throws(() => createServices({ ...full, [key]: '' }), TypeError);
    }

    assert.throws(() => createServices(mockSecurityPlaneConfig({ accessTokenTtlSec: 901 })), TypeError);
    assert.throws(() => createServices(mockSecurityPlaneConfig({ playbackTokenTtlSec: 1800 })), TypeError);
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

    const stored = await services.store.getItem('VAULT#user-7', 'PROVIDER#discord');
    assert.ok(stored && typeof stored['encryptedPayload'] === 'string');
    assert.ok(!JSON.stringify(stored).includes('raw-access-secret-xyz'));

    const refreshed = await sut.refreshPartnerToken('user-7', 'discord', 'corr-v2');
    assert.equal(refreshed.connected, true);
    assert.ok(audits.some((a) => a.eventType === SECURITY_AUDIT_EVENTS.OAUTH_VAULT_REFRESHED));
  });

  it('enforces 404, 429 no-retry, 490 insufficient-scope, 498 corrupt delete, and transient retry recovery', async () => {
    let calls = 0;
    const services = createServices(mockSecurityPlaneConfig({ maxRefreshRetries: 3 }), {
      nowEpochSec: () => nowSec,
      onAudit: (r) => audits.push(r),
      upstreamOAuth: {
        async refreshToken(provider) {
          calls += 1;
          if (provider === 'rate-limited') throw new UpstreamOAuthError(429, 'rate_limited', 'Slow down');
          if (provider === 'scope-err') throw new UpstreamOAuthError(403, 'insufficient_scope', 'Missing scope');
          if (provider === 'corrupt') throw new UpstreamOAuthError(400, 'invalid_grant', 'Revoked');
          if (provider === 'flaky' && calls < 2) throw new UpstreamOAuthError(503, 'temporarily_unavailable', 'Retry');
          return { accessToken: 'recovered-at', refreshToken: 'recovered-rt', expiresInSec: 3600, scope: 'scrobble' };
        },
      },
    });
    const sut = services.oauthVaultService;

    await assert.rejects(
      () => sut.refreshPartnerToken('missing', 'trakt', 'c-404'),
      (err) => err instanceof SecurityDomainError && err.statusCode === 404,
    );

    for (const provider of ['rate-limited', 'scope-err', 'corrupt', 'flaky']) {
      await sut.storePartnerToken(
        'u-vault',
        { provider, accessToken: 'a', refreshToken: 'r', scope: 'read', expiresAtEpochSec: nowSec + 600 },
        'c-store',
      );
    }

    await assert.rejects(
      () => sut.refreshPartnerToken('u-vault', 'rate-limited', 'c-429'),
      (err) => err instanceof SecurityDomainError && err.statusCode === 429,
    );
    await assert.rejects(
      () => sut.refreshPartnerToken('u-vault', 'scope-err', 'c-490'),
      (err) => err instanceof SecurityDomainError && err.statusCode === 490,
    );
    await assert.rejects(
      () => sut.refreshPartnerToken('u-vault', 'corrupt', 'c-498'),
      (err) => err instanceof SecurityDomainError && err.statusCode === 498,
    );
    assert.equal((await sut.getPartnerStatus('u-vault', 'corrupt')).connected, false);

    calls = 0;
    const recovered = await sut.refreshPartnerToken('u-vault', 'flaky', 'c-ok');
    assert.equal(calls, 2);
    assert.equal(recovered.connected, true);
  });
});
