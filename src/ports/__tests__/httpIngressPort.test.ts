import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createHttpApiLambdaHandler } from '#src/aws/index';
import { createServices } from '#src/services/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import {
  DEFAULT_ALLOWED_CORS_ORIGINS,
  MAX_INGRESS_BODY_BYTES,
  NO_STORE_CACHE_CONTROL,
  PAYLOAD_TOO_LARGE_ERROR_NAME,
} from '../httpIngressPort.ts';

describe('httpIngressPort', () => {
  it('should enforce 64KB 413 + no-store parity and allow injected CORS origins on JWKS', async () => {
    assert.equal(MAX_INGRESS_BODY_BYTES, 64 * 1024);
    assert.equal(NO_STORE_CACHE_CONTROL, 'no-store');
    assert.equal(PAYLOAD_TOO_LARGE_ERROR_NAME, 'PAYLOAD_TOO_LARGE');
    assert.ok(DEFAULT_ALLOWED_CORS_ORIGINS.includes('http://localhost:4173'));

    const config = mockSecurityPlaneConfig({
      corsAllowOrigins: ['https://bradleyawodu.com', ...DEFAULT_ALLOWED_CORS_ORIGINS],
    });
    const handler = createHttpApiLambdaHandler(createServices(config));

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
