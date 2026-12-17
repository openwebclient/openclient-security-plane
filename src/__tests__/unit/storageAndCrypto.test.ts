import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  DynamoConditionalCheckError,
  SECURITY_AUDIT_EVENTS,
  SecurityDomainError,
  UpstreamOAuthError,
  createInMemoryDynamoStore,
  createLocalKmsCryptoProvider,
  createServices,
  mockSecurityPlaneConfig,
  signJwt,
  verifyJwt,
  type DynamoDocumentStore,
  type KmsCryptoProvider,
  type SecurityAuditRecord,
} from '../../../dist/src/index.js';

describe('DynamoDocumentStore (createInMemoryDynamoStore)', () => {
  let sut: DynamoDocumentStore;
  let nowSec: number;

  beforeEach(() => {
    nowSec = 1_750_400_000;
    sut = createInMemoryDynamoStore(() => nowSec);
  });

  describe('putItem conditional writes (ifNotExists)', () => {
    it('should throw DynamoConditionalCheckError when inserting a duplicate active key with ifNotExists', async () => {
      await sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#s1', ttl: nowSec + 60 }, { ifNotExists: true });

      await assert.rejects(
        () => sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#s1', ttl: nowSec + 120 }, { ifNotExists: true }),
        (err) => err instanceof DynamoConditionalCheckError && err.name === 'DynamoConditionalCheckError',
      );
    });

    it('should succeed with ifNotExists after the prior record TTL has expired', async () => {
      await sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#s1', ttl: nowSec + 30, generation: 1 }, { ifNotExists: true });
      nowSec += 30;

      await sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#s1', ttl: nowSec + 60, generation: 2 }, { ifNotExists: true });
      const stored = await sut.getItem('LEASE#u1', 'SESSION#s1');

      assert.ok(stored);
      assert.equal(stored.generation, 2);
    });
  });

  describe('queryByPk', () => {
    it('should filter by skPrefix, sort lexicographically by sk, and exclude expired records', async () => {
      await sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#c', ttl: nowSec + 60 });
      await sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#a', ttl: nowSec + 60 });
      await sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#b', ttl: nowSec - 1 });
      await sut.putItem({ pk: 'LEASE#u1', sk: 'META#profile', ttl: nowSec + 60 });
      await sut.putItem({ pk: 'LEASE#u2', sk: 'SESSION#z', ttl: nowSec + 60 });

      const activeSessions = await sut.queryByPk('LEASE#u1', 'SESSION#');

      assert.deepEqual(
        activeSessions.map((r) => r.sk),
        ['SESSION#a', 'SESSION#c'],
      );
    });

    it('should return all active records for a partition when skPrefix is omitted', async () => {
      await sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#2', ttl: nowSec + 60 });
      await sut.putItem({ pk: 'LEASE#u1', sk: 'META#1', ttl: nowSec + 60 });

      const all = await sut.queryByPk('LEASE#u1');

      assert.deepEqual(
        all.map((r) => r.sk),
        ['META#1', 'SESSION#2'],
      );
    });
  });

  describe('drainExpiredByPrefix', () => {
    it('should drain only expired records matching pkPrefix while keeping active and other-prefix items', async () => {
      await sut.putItem({ pk: 'VAULT#u1', sk: 'PROVIDER#trakt', ttl: nowSec - 10 });
      await sut.putItem({ pk: 'VAULT#u1', sk: 'PROVIDER#discord', ttl: nowSec + 100 });
      await sut.putItem({ pk: 'VAULT#u2', sk: 'PROVIDER#no-ttl' });
      await sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#expired', ttl: nowSec - 5 });

      const drained = await sut.drainExpiredByPrefix('VAULT#', nowSec);

      assert.equal(drained.length, 1);
      const firstDrained = drained[0];
      assert.ok(firstDrained);
      assert.equal(firstDrained.pk, 'VAULT#u1');
      assert.equal(firstDrained.sk, 'PROVIDER#trakt');

      assert.equal(await sut.getItem('VAULT#u1', 'PROVIDER#trakt'), null);
      assert.ok(await sut.getItem('VAULT#u1', 'PROVIDER#discord'));
      assert.ok(await sut.getItem('VAULT#u2', 'PROVIDER#no-ttl'));
      // Non-matching prefix expired record remains until drained under its own prefix
      const drainedLeases = await sut.drainExpiredByPrefix('LEASE#', nowSec);
      assert.equal(drainedLeases.length, 1);
    });
  });
});

describe('KmsCryptoProvider & JWT Token Utils', () => {
  let sut: KmsCryptoProvider;
  let nowSec: number;

  beforeEach(() => {
    nowSec = 1_750_500_000;
    sut = createLocalKmsCryptoProvider();
  });

  describe('decryptSecret', () => {
    it('should round-trip encrypt and decrypt secrets using AES-256-GCM', async () => {
      const ciphertext = await sut.encryptSecret('partner-refresh-secret-value');
      const plaintext = await sut.decryptSecret(ciphertext);

      assert.notEqual(ciphertext, 'partner-refresh-secret-value');
      assert.equal(plaintext, 'partner-refresh-secret-value');
    });

    it('should reject malformed or truncated ciphertext', async () => {
      const tooShort = Buffer.alloc(20).toString('base64url');

      await assert.rejects(() => sut.decryptSecret(tooShort), {
        message: 'Malformed vault ciphertext.',
      });
    });

    it('should reject ciphertext whose GCM authentication tag or payload was tampered with', async () => {
      const ciphertext = await sut.encryptSecret('sensitive-payload');
      const raw = Buffer.from(ciphertext, 'base64url');
      const lastIndex = raw.length - 1;
      const lastByte = raw[lastIndex];
      assert.ok(lastByte !== undefined);
      raw[lastIndex] = lastByte ^ 0xff;
      const tampered = raw.toString('base64url');

      await assert.rejects(() => sut.decryptSecret(tampered));
    });
  });

  describe('verifyJwt', () => {
    it('should return null when token does not contain three dot-separated segments', async () => {
      assert.equal(await verifyJwt('only.two', sut, nowSec), null);
      assert.equal(await verifyJwt('single-segment', sut, nowSec), null);
    });

    it('should return null when any JWT segment is empty', async () => {
      assert.equal(await verifyJwt('header..signature', sut, nowSec), null);
    });

    it('should return null when the JWT signature is tampered with', async () => {
      const token = await signJwt({ sub: 'u-1', exp: nowSec + 300 }, sut);
      const [header, payload] = token.split('.');
      const tampered = `${header}.${payload}.${Buffer.alloc(64, 1).toString('base64url')}`;

      assert.equal(await verifyJwt(tampered, sut, nowSec), null);
    });

    it('should return null when current time is at or past token exp claim', async () => {
      const token = await signJwt({ sub: 'u-1', exp: nowSec + 60 }, sut);

      assert.ok(await verifyJwt(token, sut, nowSec + 59));
      assert.equal(await verifyJwt(token, sut, nowSec + 60), null);
      assert.equal(await verifyJwt(token, sut, nowSec + 120), null);
    });

    it('should return null when a validly signed token contains non-JSON payload segments', async () => {
      const header = Buffer.from('not-json', 'utf8').toString('base64url');
      const payload = Buffer.from('also-not-json', 'utf8').toString('base64url');
      const sig = (await sut.signBytes(Buffer.from(`${header}.${payload}`, 'utf8'))).toString('base64url');

      assert.equal(await verifyJwt(`${header}.${payload}.${sig}`, sut, nowSec), null);
    });
  });
});

describe('OAuthVaultService failure and retry workflows', () => {
  let nowSec: number;
  let audits: SecurityAuditRecord[];

  beforeEach(() => {
    nowSec = 1_750_600_000;
    audits = [];
  });

  describe('refreshPartnerToken', () => {
    it('should throw 404 VAULT_CREDENTIAL_NOT_FOUND when refreshing a missing credential', async () => {
      const services = createServices(mockSecurityPlaneConfig(), {
        nowEpochSec: () => nowSec,
        onAudit: (r) => audits.push(r),
      });

      await assert.rejects(
        () => services.oauthVaultService.refreshPartnerToken('user-missing', 'trakt', 'corr-404'),
        (err: unknown) =>
          err instanceof SecurityDomainError &&
          err.statusCode === 404 &&
          err.errorCode === 'VAULT_CREDENTIAL_NOT_FOUND',
      );
    });

    it('should throw 490 UPSTREAM_INSUFFICIENT_SCOPE without retrying or deleting the stored record', async () => {
      let calls = 0;
      const services = createServices(mockSecurityPlaneConfig({ maxRefreshRetries: 3 }), {
        nowEpochSec: () => nowSec,
        onAudit: (r) => audits.push(r),
        upstreamOAuth: {
          async refreshToken() {
            calls += 1;
            throw new UpstreamOAuthError(403, 'insufficient_scope', 'Missing presence scope');
          },
        },
      });
      const sut = services.oauthVaultService;

      await sut.storePartnerToken(
        'user-scope-err',
        { provider: 'discord', accessToken: 'a', refreshToken: 'r', scope: 'read', expiresAtEpochSec: nowSec + 600 },
        'corr-store',
      );

      await assert.rejects(
        () => sut.refreshPartnerToken('user-scope-err', 'discord', 'corr-490'),
        (err: unknown) =>
          err instanceof SecurityDomainError &&
          err.statusCode === 490 &&
          err.errorCode === 'UPSTREAM_INSUFFICIENT_SCOPE',
      );

      assert.equal(calls, 1);
      assert.equal((await sut.getPartnerStatus('user-scope-err', 'discord')).connected, true);
    });

    it('should delete the corrupt record and throw 498 UPSTREAM_CORRUPT_TOKEN after 3 transient 500 errors', async () => {
      let calls = 0;
      const services = createServices(mockSecurityPlaneConfig({ maxRefreshRetries: 3 }), {
        nowEpochSec: () => nowSec,
        onAudit: (r) => audits.push(r),
        upstreamOAuth: {
          async refreshToken() {
            calls += 1;
            throw new UpstreamOAuthError(500, 'server_error', 'Upstream outage');
          },
        },
      });
      const sut = services.oauthVaultService;

      await sut.storePartnerToken(
        'user-retry',
        { provider: 'trakt', accessToken: 'a', refreshToken: 'r', scope: 'scrobble', expiresAtEpochSec: nowSec + 600 },
        'corr-store',
      );

      await assert.rejects(
        () => sut.refreshPartnerToken('user-retry', 'trakt', 'corr-retry-exhaust'),
        (err: unknown) =>
          err instanceof SecurityDomainError &&
          err.statusCode === 498 &&
          err.errorCode === 'UPSTREAM_CORRUPT_TOKEN',
      );

      assert.equal(calls, 3);
      assert.equal((await sut.getPartnerStatus('user-retry', 'trakt')).connected, false);
      assert.ok(
        audits.some(
          (a) => a.eventType === SECURITY_AUDIT_EVENTS.OAUTH_VAULT_CORRUPT_DELETED && a.details.attempt === 3,
        ),
      );
    });

    it('should recover and store refreshed tokens when a transient failure succeeds on a subsequent retry', async () => {
      let calls = 0;
      const services = createServices(mockSecurityPlaneConfig({ maxRefreshRetries: 3 }), {
        nowEpochSec: () => nowSec,
        onAudit: (r) => audits.push(r),
        upstreamOAuth: {
          async refreshToken() {
            calls += 1;
            if (calls < 2) throw new UpstreamOAuthError(503, 'temporarily_unavailable', 'Try again');
            return { accessToken: 'recovered-at', refreshToken: 'recovered-rt', expiresInSec: 3600, scope: 'scrobble' };
          },
        },
      });
      const sut = services.oauthVaultService;

      await sut.storePartnerToken(
        'user-recover',
        { provider: 'trakt', accessToken: 'a', refreshToken: 'r', scope: 'scrobble', expiresAtEpochSec: nowSec + 600 },
        'corr-store',
      );

      const status = await sut.refreshPartnerToken('user-recover', 'trakt', 'corr-recover');

      assert.equal(calls, 2);
      assert.equal(status.connected, true);
      assert.equal(status.expiresAtEpochSec, nowSec + 3600);
      assert.ok(audits.some((a) => a.eventType === SECURITY_AUDIT_EVENTS.OAUTH_VAULT_REFRESHED && a.details.attempt === 2));
    });
  });
});
