import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ConditionalWriteConflictError,
  DEFAULT_ALLOWED_CORS_ORIGINS,
  DynamoConditionalCheckError,
  MAX_INGRESS_BODY_BYTES,
  createHttpApiLambdaHandler,
  createInMemoryDynamoStore,
  createLocalKmsCryptoProvider,
  createManagedSecretVault,
  createServices,
  mockSecurityPlaneConfig,
  type CryptographicKmsPort,
  type DocumentAndTtlKvStorePort,
} from '../../../dist/src/index.js';

describe('RFC-003 §2.7 Provider-Agnostic Capability Ports & CORS Parity', () => {
  it('should conform DynamoDB and KMS adapters to DocumentAndTtlKvStorePort and CryptographicKmsPort', async () => {
    const store: DocumentAndTtlKvStorePort = createInMemoryDynamoStore();
    await store.putItem({ pk: 'DEVICE#1', sk: 'META', value: 'ok' }, { ifNotExists: true });

    await assert.rejects(
      () => store.putItem({ pk: 'DEVICE#1', sk: 'META', value: 'dup' }, { ifNotExists: true }),
      (err: unknown) => err instanceof ConditionalWriteConflictError && err instanceof DynamoConditionalCheckError,
    );

    const kms: CryptographicKmsPort = createLocalKmsCryptoProvider('kid-1', 'vault-1');
    const sig = await kms.signBytes(Buffer.from('payload'));
    assert.equal(await kms.verifyBytes(Buffer.from('payload'), sig, 'kid-1'), true);

    const cipher = await kms.encryptSecret('partner-token-xyz');
    assert.equal(await kms.decryptSecret(cipher), 'partner-token-xyz');
  });

  it('should enforce TTL caching and recursive secret redaction in createManagedSecretVault', async () => {
    let now = 1_000;
    let calls = 0;
    const vault = createManagedSecretVault({
      ttlMs: 5_000,
      nowMs: () => now,
      loader: async (key) => {
        calls += 1;
        return key === 'PARTNER_SECRET' ? 'super-secret-value-999' : null;
      },
    });

    assert.equal(await vault.getSecret('PARTNER_SECRET'), 'super-secret-value-999');
    assert.equal(await vault.getSecret('PARTNER_SECRET'), 'super-secret-value-999');
    assert.equal(calls, 1);

    now = 7_000;
    assert.equal(await vault.getSecret('PARTNER_SECRET'), 'super-secret-value-999');
    assert.equal(calls, 2);

    vault.invalidateSecret('PARTNER_SECRET');
    assert.equal(await vault.getSecret('PARTNER_SECRET'), 'super-secret-value-999');
    assert.equal(calls, 3);

    const redacted = vault.redactForAudit({
      authorization: 'Bearer abc',
      nested: { note: 'leaked super-secret-value-999 in log', token: 'raw-tok', safe: 'ok' },
    });
    assert.equal(redacted.authorization, '[REDACTED]');
    assert.equal(redacted.nested.token, '[REDACTED]');
    assert.equal(redacted.nested.note, 'leaked [REDACTED] in log');
    assert.equal(redacted.nested.safe, 'ok');
  });

  it('should enforce 64KB 413 + no-store parity and allow bradleyawodu.com CORS on JWKS', async () => {
    assert.equal(MAX_INGRESS_BODY_BYTES, 64 * 1024);
    assert.ok(DEFAULT_ALLOWED_CORS_ORIGINS.includes('https://bradleyawodu.com'));
    assert.ok(DEFAULT_ALLOWED_CORS_ORIGINS.includes('https://bbcawodu-portfolio.web.app'));

    const handler = createHttpApiLambdaHandler(createServices(mockSecurityPlaneConfig()));

    const jwksRes = await handler({
      rawPath: '/.well-known/jwks.json',
      headers: { origin: 'https://bradleyawodu.com' },
      requestContext: { http: { method: 'GET', path: '/.well-known/jwks.json' } },
    });
    assert.equal(jwksRes.statusCode, 200);
    assert.equal(jwksRes.headers['access-control-allow-origin'], 'https://bradleyawodu.com');
    assert.equal(jwksRes.headers['vary'], 'Origin');

    const oversized = await handler({
      rawPath: '/v1/device-auth/start',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deviceId: 'x'.repeat(70 * 1024) }),
      requestContext: { http: { method: 'POST', path: '/v1/device-auth/start' } },
    });
    assert.equal(oversized.statusCode, 413);
    assert.equal(oversized.headers['cache-control'], 'no-store');
  });
});
