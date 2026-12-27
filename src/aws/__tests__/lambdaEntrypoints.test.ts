import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  deviceAuthHandler,
  loadConfigFromEnv,
  opsSignalsHandler,
  ottEdgeHandler,
  resetLambdaServicesCache,
} from '../lambdaEntrypoints.ts';

describe('lambdaEntrypoints', () => {
  it('should parse stage, CORS allowlist, and positive TTL overrides in loadConfigFromEnv', () => {
    const cfg = loadConfigFromEnv({
      STAGE: 'stg',
      TABLE_NAME: 'tbl-stg',
      ACCESS_TOKEN_TTL_SEC: '300',
      LEASE_TTL_SEC: 'invalid',
      CORS_ALLOW_ORIGINS: 'https://a.example, https://b.example',
    });

    assert.equal(cfg.stage, 'stg');
    assert.equal(cfg.tableName, 'tbl-stg');
    assert.equal(cfg.accessTokenTtlSec, 300);
    assert.equal(cfg.leaseTtlSec, 90);
    assert.deepEqual(cfg.corsAllowOrigins, ['https://a.example', 'https://b.example']);
  });

  it('should initialize warm-start lambdaEntrypoints from env when USE_LOCAL_PROVIDERS=true', async () => {
    const prev = process.env['USE_LOCAL_PROVIDERS'];
    process.env['USE_LOCAL_PROVIDERS'] = 'true';
    resetLambdaServicesCache();

    try {
      const res = await deviceAuthHandler({
        rawPath: '/.well-known/jwks.json',
        requestContext: { http: { method: 'GET' } },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(JSON.parse(res.body).data.keys[0].alg, 'ES256');

      const opsRes = await opsSignalsHandler({
        rawPath: '/v1/ops/signals/summary',
        requestContext: { http: { method: 'GET' } },
      });
      assert.equal(opsRes.statusCode, 200);

      const ottRes = await ottEdgeHandler({
        rawPath: '/content/v2/discover/home_feed',
        requestContext: { http: { method: 'GET' } },
      });
      assert.equal(ottRes.statusCode, 401);
    } finally {
      resetLambdaServicesCache();
      if (prev === undefined) delete process.env['USE_LOCAL_PROVIDERS'];
      else process.env['USE_LOCAL_PROVIDERS'] = prev;
    }
  });
});
