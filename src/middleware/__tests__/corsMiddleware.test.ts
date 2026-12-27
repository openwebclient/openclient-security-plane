import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createServices } from '#src/services/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { corsAllowlistMiddleware } from '../corsMiddleware.ts';
import { composePipeline, errorEnvelopeMiddleware } from '../pipeline.ts';

describe('corsMiddleware', () => {
  it('should allow explicitly listed origins, strip wildcard *, and handle OPTIONS preflight', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const handler = composePipeline(
      services,
      async () => ({ statusCode: 200, headers: {}, body: { code: 200, type: 'OK', message: 'ok' } }),
      [
        corsAllowlistMiddleware({
          allowedOrigins: ['https://bbcawodu.github.io', '*'],
          allowCredentials: true,
        }),
        errorEnvelopeMiddleware(),
      ],
    );

    const allowedPreflight = await handler({
      method: 'OPTIONS',
      path: '/v1/tokens/refresh',
      headers: { Origin: 'https://bbcawodu.github.io' },
      query: {},
      pathParams: {},
      body: null,
      correlationId: 'corr-1',
    });
    assert.equal(allowedPreflight.statusCode, 204);
    assert.equal(allowedPreflight.headers['access-control-allow-origin'], 'https://bbcawodu.github.io');
    assert.equal(allowedPreflight.headers['access-control-allow-credentials'], 'true');
    assert.equal(allowedPreflight.headers['vary'], 'Origin');

    const deniedPreflight = await handler({
      method: 'OPTIONS',
      path: '/v1/tokens/refresh',
      headers: { Origin: 'https://evil.example' },
      query: {},
      pathParams: {},
      body: null,
      correlationId: 'corr-2',
    });
    assert.equal(deniedPreflight.statusCode, 403);
    assert.equal(deniedPreflight.headers['access-control-allow-origin'], undefined);

    const untrustedGet = await handler({
      method: 'GET',
      path: '/healthz',
      headers: { Origin: 'https://evil.example' },
      query: {},
      pathParams: {},
      body: null,
      correlationId: 'corr-3',
    });
    assert.equal(untrustedGet.statusCode, 200);
    assert.equal(untrustedGet.headers['access-control-allow-origin'], undefined);
  });
});
