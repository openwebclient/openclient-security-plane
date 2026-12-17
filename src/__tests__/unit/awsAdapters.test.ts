import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import type {
  AwsDynamoTransport,
  AwsKmsTransport,
  DynamoRecord,
} from '../../../dist/src/index.js';
import {
  createAwsSdkDynamoStore,
  createAwsSdkKmsProvider,
  createHttpApiLambdaHandler,
  createServices,
  createSnsRefreshLambdaHandler,
  derToIeeeP1363,
  deviceAuthHandler,
  DynamoConditionalCheckError,
  ieeeP1363ToDer,
  loadConfigFromEnv,
  mockSecurityPlaneConfig,
  resetLambdaServicesCache,
  spkiDerToPublicJwk,
} from '../../../dist/src/index.js';

describe('AWS ECDSA DER <-> IEEE-P1363 and SPKI JWK encoding', () => {
  it('should round-trip real P-256 DER signatures through 64-byte IEEE-P1363 and verify cleanly', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const payload = Buffer.from('openclient-es256-jwt-signing-input', 'utf8');
    const derSig = crypto.sign('sha256', payload, { key: privateKey, dsaEncoding: 'der' });

    const ieee = derToIeeeP1363(derSig);
    assert.equal(ieee.length, 64);
    assert.equal(crypto.verify('sha256', payload, { key: publicKey, dsaEncoding: 'ieee-p1363' }, ieee), true);

    const rebuiltDer = ieeeP1363ToDer(ieee);
    assert.equal(crypto.verify('sha256', payload, { key: publicKey, dsaEncoding: 'der' }, rebuiltDer), true);

    const spkiDer = publicKey.export({ format: 'der', type: 'spki' });
    const jwk = spkiDerToPublicJwk(Buffer.from(spkiDer), 'kms-key-1');
    assert.equal(jwk.kty, 'EC');
    assert.equal(jwk.crv, 'P-256');
    assert.equal(jwk.alg, 'ES256');
    assert.equal(jwk.kid, 'kms-key-1');
    assert.ok(jwk.x && jwk.y);
  });

  it('should reject malformed DER headers and non-64-byte IEEE-P1363 inputs', () => {
    assert.throws(() => derToIeeeP1363(Buffer.from([0x01, 0x02])), /ASN\.1 DER/);
    assert.throws(() => ieeeP1363ToDer(Buffer.alloc(32)), /64-byte/);
  });
});

describe('createAwsSdkDynamoStore', () => {
  it('should filter expired TTL records and map ConditionalCheckFailedException to DynamoConditionalCheckError', async () => {
    const backed = new Map<string, DynamoRecord>();
    const calls: Array<readonly [string, unknown]> = [];
    const transport: AwsDynamoTransport = {
      async getItem({ key }) {
        calls.push(['get', key]);
        return backed.get(`${key.pk}|${key.sk}`) ?? null;
      },
      async putItem({ item, conditionExpression }) {
        calls.push(['put', conditionExpression]);
        const composite = `${item.pk}|${item.sk}`;
        if (conditionExpression && backed.has(composite)) {
          const err = new Error('Conditional check failed');
          err.name = 'ConditionalCheckFailedException';
          throw err;
        }
        backed.set(composite, item);
      },
      async queryByPk({ pk, skPrefix }) {
        return [...backed.values()].filter(
          (r) => r.pk === pk && (!skPrefix || String(r.sk).startsWith(skPrefix)),
        );
      },
      async deleteItem({ key }) {
        backed.delete(`${key.pk}|${key.sk}`);
      },
    };

    const sut = createAwsSdkDynamoStore({ tableName: 'sec-plane-dev', transport, nowEpochSec: () => 1000 });

    await sut.putItem({ pk: 'LEASE#u1', sk: 'ACTIVE#1', ttl: 1200 }, { ifNotExists: true });
    await assert.rejects(
      () => sut.putItem({ pk: 'LEASE#u1', sk: 'ACTIVE#1', ttl: 1200 }, { ifNotExists: true }),
      DynamoConditionalCheckError,
    );

    await sut.putItem({ pk: 'LEASE#u1', sk: 'ACTIVE#expired', ttl: 900 });
    assert.equal(await sut.getItem('LEASE#u1', 'ACTIVE#expired'), null);

    const active = await sut.queryByPk('LEASE#u1', 'ACTIVE#');
    assert.equal(active.length, 1);
    assert.equal(active[0]?.sk, 'ACTIVE#1');

    await sut.deleteItem('LEASE#u1', 'ACTIVE#1');
    assert.equal(await sut.getItem('LEASE#u1', 'ACTIVE#1'), null);
    assert.deepEqual(await sut.drainExpiredByPrefix('LEASE#', 1000), []);
  });
});

describe('createAwsSdkKmsProvider', () => {
  it('should isolate signing vs vault key IDs, normalize ES256 signatures, and cache getPublicJwk', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const usedKeys: Array<readonly [string, string]> = [];
    let getPublicKeyCalls = 0;

    const transport: AwsKmsTransport = {
      async sign({ keyId, message }) {
        usedKeys.push(['sign', keyId]);
        return crypto.sign('sha256', message, { key: privateKey, dsaEncoding: 'der' });
      },
      async verify({ keyId, message, signature }) {
        usedKeys.push(['verify', keyId]);
        return crypto.verify('sha256', message, { key: publicKey, dsaEncoding: 'der' }, signature);
      },
      async getPublicKey({ keyId }) {
        getPublicKeyCalls += 1;
        usedKeys.push(['getPublicKey', keyId]);
        return Buffer.from(publicKey.export({ format: 'der', type: 'spki' }));
      },
      async encrypt({ keyId, plaintext }) {
        usedKeys.push(['encrypt', keyId]);
        return Buffer.from(`enc:${plaintext.toString('utf8')}`, 'utf8');
      },
      async decrypt({ keyId, ciphertextBlob }) {
        usedKeys.push(['decrypt', keyId]);
        return Buffer.from(ciphertextBlob.toString('utf8').replace(/^enc:/, ''), 'utf8');
      },
    };

    const sut = createAwsSdkKmsProvider({
      signingKeyId: 'arn:aws:kms:us-east-1:111:key/signing',
      vaultKeyId: 'arn:aws:kms:us-east-1:111:key/vault',
      transport,
    });

    const msg = Buffer.from('jwt-payload', 'utf8');
    const sig = await sut.signBytes(msg);
    assert.equal(sig.length, 64);
    assert.equal(await sut.verifyBytes(msg, sig), true);

    const jwk1 = await sut.getPublicJwk();
    const jwk2 = await sut.getPublicJwk();
    assert.equal(getPublicKeyCalls, 1);
    assert.deepEqual(jwk1, jwk2);

    const encrypted = await sut.encryptSecret('partner-refresh-secret');
    assert.equal(await sut.decryptSecret(encrypted), 'partner-refresh-secret');

    assert.ok(usedKeys.some(([op, id]) => op === 'sign' && id.endsWith('/signing')));
    assert.ok(usedKeys.some(([op, id]) => op === 'encrypt' && id.endsWith('/vault')));
  });
});

describe('AWS API Gateway HTTP API v2 and SNS Lambda adapters', () => {
  it('should route API Gateway v2 events through Middleware-DI and reject invalid JSON with 400', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const handler = createHttpApiLambdaHandler(services);

    const health = await handler({
      rawPath: '/healthz',
      requestContext: { requestId: 'req-1', http: { method: 'GET', path: '/healthz' } },
    });
    assert.equal(health.statusCode, 200);
    assert.equal(JSON.parse(health.body).data.status, 'healthy');

    const started = await handler({
      rawPath: '/v1/device-auth/start',
      headers: { 'Content-Type': 'application/json' },
      body: Buffer.from(JSON.stringify({ deviceId: 'tv-living-room', clientClass: 'smart-tv' })).toString('base64'),
      isBase64Encoded: true,
      requestContext: { requestId: 'req-2', http: { method: 'POST', path: '/v1/device-auth/start' } },
    });
    assert.equal(started.statusCode, 201);
    assert.ok(JSON.parse(started.body).data.deviceCode);

    const badJson = await handler({
      rawPath: '/v1/device-auth/start',
      body: '{invalid-json',
      requestContext: { http: { method: 'POST' } },
    });
    assert.equal(badJson.statusCode, 400);
    assert.equal(badJson.headers['cache-control'], 'no-store');
    assert.equal(JSON.parse(badJson.body).type, 'Invalid Request');
    assert.match(JSON.parse(badJson.body).message, /Malformed JSON/i);
  });

  it('should reject oversized plain and base64 payloads exceeding 64KB with 413 and cache-control: no-store', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const handler = createHttpApiLambdaHandler(services);
    const oversized = JSON.stringify({ deviceId: 'x'.repeat(70 * 1024) });

    const plainRes = await handler({
      rawPath: '/v1/device-auth/start',
      body: oversized,
      requestContext: { http: { method: 'POST' } },
    });
    assert.equal(plainRes.statusCode, 413);
    assert.equal(plainRes.headers['cache-control'], 'no-store');
    assert.equal(JSON.parse(plainRes.body).type, 'Payload Too Large');

    const base64Res = await handler({
      rawPath: '/v1/device-auth/start',
      body: Buffer.from(oversized, 'utf8').toString('base64'),
      isBase64Encoded: true,
      requestContext: { http: { method: 'POST' } },
    });
    assert.equal(base64Res.statusCode, 413);
    assert.equal(base64Res.headers['cache-control'], 'no-store');
  });

  it('should refresh valid SNS partner records and isolate failing siblings in one batch', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    await services.oauthVaultService.storePartnerToken(
      'user-sns-1',
      {
        provider: 'discord',
        accessToken: 'at-1',
        refreshToken: 'rt-1',
        expiresAtEpochSec: Math.floor(Date.now() / 1000) + 3600,
        scope: 'presence:write',
      },
      'corr-sns-1',
    );

    const snsHandler = createSnsRefreshLambdaHandler(services);
    const result = await snsHandler({
      Records: [
        { Sns: { MessageId: 'm-1', Message: JSON.stringify({ userId: 'user-sns-1', provider: 'discord' }) } },
        { Sns: { MessageId: 'm-2', Message: JSON.stringify({ userId: 'missing-user', provider: 'discord' }) } },
      ],
    });

    assert.equal(result.refreshed, 1);
    assert.equal(result.failed.length, 1);
  });

  it('should initialize warm-start lambdaEntrypoints from env when USE_LOCAL_PROVIDERS=true', async () => {
    const prev = process.env.USE_LOCAL_PROVIDERS;
    process.env.USE_LOCAL_PROVIDERS = 'true';
    resetLambdaServicesCache();
    try {
      const cfg = loadConfigFromEnv({ STAGE: 'stg', TABLE_NAME: 'tbl-stg' });
      assert.equal(cfg.stage, 'stg');
      assert.equal(cfg.tableName, 'tbl-stg');

      const res = await deviceAuthHandler({
        rawPath: '/.well-known/jwks.json',
        requestContext: { http: { method: 'GET' } },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(JSON.parse(res.body).data.keys[0].alg, 'ES256');
    } finally {
      resetLambdaServicesCache();
      if (prev === undefined) delete process.env.USE_LOCAL_PROVIDERS;
      else process.env.USE_LOCAL_PROVIDERS = prev;
    }
  });
});
