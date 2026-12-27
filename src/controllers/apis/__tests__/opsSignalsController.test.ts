import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createServices, OPS_SIGNALS_LIMITS } from '#src/services/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { getOpsSignalsSummaryController, ingestOpsSignalsController } from '../opsSignalsController.ts';

describe('opsSignalsController', () => {
  it('should reject invalid or oversized payloads and return accepted summary on GET', async () => {
    const services = createServices(mockSecurityPlaneConfig());

    const bad = await ingestOpsSignalsController({
      method: 'POST',
      path: '/v1/ops/signals',
      headers: {},
      query: {},
      pathParams: {},
      body: { events: 'nope' },
      correlationId: 'c1',
      dependencies: services,
    });
    assert.equal(bad.statusCode, 400);

    const huge = await ingestOpsSignalsController({
      method: 'POST',
      path: '/v1/ops/signals',
      headers: {},
      query: {},
      pathParams: {},
      body: { events: [{ kind: 'custom', name: 'big', attrs: { blob: 'x'.repeat(OPS_SIGNALS_LIMITS.maxPayloadBytes + 100) } }] },
      correlationId: 'c2',
      dependencies: services,
    });
    assert.equal(huge.statusCode, 413);

    const ok = await ingestOpsSignalsController({
      method: 'POST',
      path: '/v1/ops/signals',
      headers: {},
      query: {},
      pathParams: {},
      body: { app: 'workbench', events: [{ kind: 'route_view', name: 'nav', route: '/home' }] },
      correlationId: 'c3',
      dependencies: services,
    });
    assert.equal(ok.statusCode, 202);

    const summary = await getOpsSignalsSummaryController({
      method: 'GET',
      path: '/v1/ops/signals/summary',
      headers: {},
      query: {},
      pathParams: {},
      body: null,
      correlationId: 'c4',
      dependencies: services,
    });
    assert.equal(summary.statusCode, 200);
    assert.equal(summary.headers['cache-control'], 'no-store');
  });
});
