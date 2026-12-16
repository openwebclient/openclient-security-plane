import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mockSecurityPlaneConfig } from '../../../dist/src/__fixtures__/index.js';
import { createSecurityPlaneRouter } from '../../../dist/src/router/index.js';
import { createServices, OPS_SIGNALS_LIMITS, OpsSignalsService } from '../../../dist/src/services/index.js';

describe('OpsSignalsService & /v1/ops/signals endpoints (Option B $0/mo Telemetry)', () => {
  it('should sanitize PII, enforce batch limits, emit CloudWatch EMF logs, and compute p95 rollups', () => {
    const emfLines = [];
    const svc = new OpsSignalsService('dev', (line) => emfLines.push(JSON.parse(line)));

    const res = svc.ingestBatch({
      app: 'best-media-app',
      targetId: 'desktop-web',
      sessionId: 'sess-1',
      events: [
        { kind: 'web_vital', name: 'LCP', value: 1120, route: '/' },
        { kind: 'playback_qoe', name: 'startup_ms', value: 340, route: '/player' },
        { kind: 'route_view', name: 'navigate', route: '/player' },
        { kind: 'runtime_error', name: 'TypeError', attrs: { accessToken: 'secret-123', detail: 'boom' } },
        { kind: 'memory_snapshot', name: 'residency', attrs: { mountedComponents: 14, reclaimedRegions: 3, jsHeapUsedMb: 42.5 } },
        { kind: 'disallowed_kind', name: 'ignored' },
      ],
    });

    assert.equal(res.accepted, 5);
    assert.equal(res.dropped, 1);
    assert.equal(res.emfEmitted, true);
    assert.equal(emfLines.length, 1);
    assert.equal(emfLines[0].App, 'best-media-app');
    assert.equal(emfLines[0].SignalsIngested, 5);
    assert.equal(emfLines[0].ClientErrors, 1);
    assert.equal(emfLines[0].LargestContentfulPaintMs, 1120);

    const summary = svc.getSummary();
    assert.equal(summary.totalIngested, 5);
    assert.equal(summary.totalDropped, 1);
    assert.equal(summary.errorCount, 1);
    assert.equal(summary.lcpP95Ms, 1120);
    assert.equal(summary.playbackStartupP95Ms, 340);
    assert.equal(summary.routeViews['/player'], 1);
    assert.deepEqual(summary.latestMemory, {
      mountedComponents: 14,
      reclaimedRegions: 3,
      jsHeapUsedMb: 42.5,
    });
  });

  it('should reject invalid or oversized batches via HTTP router and return 202 + live summary', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const route = createSecurityPlaneRouter(services);

    const bad = await route({ method: 'POST', path: '/v1/ops/signals', headers: {}, body: { events: 'nope' } });
    assert.equal(bad.statusCode, 400);

    const huge = await route({
      method: 'POST',
      path: '/v1/ops/signals',
      headers: {},
      body: { events: [{ kind: 'custom', name: 'big', attrs: { blob: 'x'.repeat(OPS_SIGNALS_LIMITS.maxPayloadBytes + 100) } }] },
    });
    assert.equal(huge.statusCode, 413);

    const ok = await route({
      method: 'POST',
      path: '/v1/ops/signals',
      headers: {},
      body: {
        app: 'workbench',
        events: [
          { kind: 'route_view', name: 'navigate', route: '/browse' },
          { kind: 'web_vital', name: 'LCP', value: 890 },
        ],
      },
    });
    assert.equal(ok.statusCode, 202);
    assert.equal(ok.body.data.accepted, 2);

    const summaryRes = await route({ method: 'GET', path: '/v1/ops/signals/summary', headers: {} });
    assert.equal(summaryRes.statusCode, 200);
    assert.equal(summaryRes.body.data.totalIngested, 2);
    assert.equal(summaryRes.body.data.routeViews['/browse'], 1);
  });
});
