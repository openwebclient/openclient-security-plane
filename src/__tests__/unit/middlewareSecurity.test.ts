import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  composePipeline,
  corsAllowlistMiddleware,
  errorEnvelopeMiddleware,
  requestCorrelationMiddleware,
} from '../../../dist/src/middleware/index.js';
import { mockSecurityPlaneConfig } from '../../../dist/src/__fixtures__/index.js';
import { createServices } from '../../../dist/src/services/index.js';
import type { SecurityAuditRecord } from '../../../dist/src/types/index.js';

describe('Strict CORS Allowlist & Correlation Middleware (RFC-003 §2.6)', () => {
  it('should allow explicitly listed origins, reject wildcard entries, and handle OPTIONS preflight', async () => {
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
    assert.equal(allowedPreflight.headers.vary, 'Origin');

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

  it('should propagate x-request-id into response headers and record structured latency audit events', async () => {
    const records: SecurityAuditRecord[] = [];
    const services = createServices(mockSecurityPlaneConfig(), { onAudit: (record) => records.push(record) });
    const handler = composePipeline(
      services,
      async (req) => ({
        statusCode: 200,
        headers: {},
        body: { code: 200, type: 'OK', message: req.correlationId },
      }),
      [requestCorrelationMiddleware(), errorEnvelopeMiddleware()],
    );

    const res = await handler({
      method: 'GET',
      path: '/healthz',
      headers: { 'X-Request-Id': 'trace-abc-123' },
      query: {},
      pathParams: {},
      body: null,
      correlationId: 'fallback',
    });

    assert.equal(res.headers['x-request-id'], 'trace-abc-123');
    assert.equal(res.body.message, 'trace-abc-123');
    assert.ok(records.some((r) => r.eventType === 'HTTP_REQUEST_COMPLETED' && r.correlationId === 'trace-abc-123'));
  });
});
