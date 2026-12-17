import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mockSecurityPlaneConfig } from '../../../dist/src/__fixtures__/index.js';
import { createSecurityPlaneRouter } from '../../../dist/src/router/index.js';
import {
  createServices,
  OPS_SIGNALS_LIMITS,
  OpsSignalsService,
  type OpsSignalsIngestResult,
  type OpsSignalsSummary,
} from '../../../dist/src/services/index.js';
import type { HttpRequestEvent } from '../../../dist/src/types/index.js';

interface EmfMetricLine {
  App?: string;
  SignalsIngested?: number;
  ClientErrors?: number;
  LargestContentfulPaintMs?: number;
}

function createRequest(
  partial: Partial<HttpRequestEvent> & { method: string; path: string },
): HttpRequestEvent {
  return {
    headers: {},
    query: {},
    pathParams: {},
    body: null,
    correlationId: 'test-ops-corr',
    ...partial,
  };
}

describe('OpsSignalsService & /v1/ops/signals endpoints (Option B $0/mo Telemetry)', () => {
  it('should sanitize PII, enforce batch limits, emit CloudWatch EMF logs, and compute p95 rollups', () => {
    const emfLines: EmfMetricLine[] = [];
    const svc = new OpsSignalsService('dev', (line) => emfLines.push(JSON.parse(line) as EmfMetricLine));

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
    const firstEmf = emfLines[0];
    assert.ok(firstEmf);
    assert.equal(firstEmf.App, 'best-media-app');
    assert.equal(firstEmf.SignalsIngested, 5);
    assert.equal(firstEmf.ClientErrors, 1);
    assert.equal(firstEmf.LargestContentfulPaintMs, 1120);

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

    const bad = await route(createRequest({ method: 'POST', path: '/v1/ops/signals', body: { events: 'nope' } }));
    assert.equal(bad.statusCode, 400);

    const huge = await route(
      createRequest({
        method: 'POST',
        path: '/v1/ops/signals',
        body: { events: [{ kind: 'custom', name: 'big', attrs: { blob: 'x'.repeat(OPS_SIGNALS_LIMITS.maxPayloadBytes + 100) } }] },
      }),
    );
    assert.equal(huge.statusCode, 413);

    const ok = await route(
      createRequest({
        method: 'POST',
        path: '/v1/ops/signals',
        body: {
          app: 'workbench',
          events: [
            { kind: 'route_view', name: 'navigate', route: '/browse' },
            { kind: 'web_vital', name: 'LCP', value: 890 },
          ],
        },
      }),
    );
    assert.equal(ok.statusCode, 202);
    const okData = ok.body.data as OpsSignalsIngestResult;
    assert.equal(okData.accepted, 2);

    const summaryRes = await route(createRequest({ method: 'GET', path: '/v1/ops/signals/summary' }));
    assert.equal(summaryRes.statusCode, 200);
    const summaryData = summaryRes.body.data as OpsSignalsSummary;
    assert.equal(summaryData.totalIngested, 2);
    assert.equal(summaryData.routeViews['/browse'], 1);
  });
});
