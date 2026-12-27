import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createServices } from '#src/services/index';
import type { SecurityAuditRecord } from '#src/types/event';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { requestCorrelationMiddleware } from '../correlationMiddleware.ts';
import { composePipeline, errorEnvelopeMiddleware } from '../pipeline.ts';

describe('correlationMiddleware', () => {
  it('should propagate x-request-id into response headers and emit redacted completion audits', async () => {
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
