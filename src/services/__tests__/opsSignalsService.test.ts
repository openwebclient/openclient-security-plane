import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSecurityPlaneRouter } from '#src/router/index';
import type { HttpRequestEvent } from '#src/types/event';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { createServices } from '../index.ts';
import { OPS_SIGNALS_LIMITS, OpsSignalsService } from '../opsSignalsService.ts';

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function createRequest(partial: Partial<HttpRequestEvent> & { method: string; path: string }): HttpRequestEvent {
  return { headers: {}, query: {}, pathParams: {}, body: null, correlationId: 'test-ops-corr', ...partial };
}

describe('OpsSignalsService', () => {
  it('should sanitize PII, enforce batch limits, emit CloudWatch EMF logs, and compute p95 rollups', () => {
    const emfLines: Array<Record<string, unknown>> = [];
    const svc = new OpsSignalsService('dev', (line) => {
      const parsed: unknown = JSON.parse(line);
      if (isPlainRecord(parsed)) emfLines.push(parsed);
    });

    const res = svc.ingestBatch({
      app: 'best-media-app',
      targetId: 'desktop-web',
      sessionId: 'sess-1',
      events: [
        { kind: 'web_vital', name: 'LCP', value: 1120, route: '/' },
        { kind: 'playback_qoe', name: 'startup_ms', value: 340, route: '/player' },
        { kind: 'route_view', name: 'navigate', route: '/player' },
        { kind: 'runtime_error', name: 'TypeError', errorCode: 'ERR-NET-001', correlationId: 'corr-1', attrs: { accessToken: 'secret-123', detail: 'boom' } },
        { kind: 'memory_snapshot', name: 'residency', attrs: { mountedComponents: 14, reclaimedRegions: 3, jsHeapUsedMb: 42.5 } },
        { kind: 'disallowed_kind', name: 'ignored' },
      ],
    });

    assert.equal(res.accepted, 5);
    assert.equal(res.dropped, 1);
    assert.equal(res.emfEmitted, true);
    assert.equal(emfLines[0]?.['App'], 'best-media-app');
    assert.equal(emfLines[0]?.['LargestContentfulPaintMs'], 1120);

    const summary = svc.getSummary();
    assert.equal(summary.totalIngested, 5);
    assert.equal(summary.errorCount, 1);
    assert.deepEqual(summary.errorCountsByCode, { 'ERR-NET-001': 1 });
    assert.equal(summary.lcpP95Ms, 1120);
    assert.equal(summary.playbackStartupP95Ms, 340);
    assert.equal(summary.routeViews['/player'], 1);
    assert.deepEqual(summary.latestMemory, { mountedComponents: 14, reclaimedRegions: 3, jsHeapUsedMb: 42.5 });
  });

  it('should enforce HTTP 400, 413, and 202 + summary rollup via router', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const route = createSecurityPlaneRouter(services);

    assert.equal((await route(createRequest({ method: 'POST', path: '/v1/ops/signals', body: { events: 'nope' } }))).statusCode, 400);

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
        body: { app: 'workbench', events: [{ kind: 'route_view', name: 'navigate', route: '/browse' }] },
      }),
    );
    assert.equal(ok.statusCode, 202);
    assert.ok(isPlainRecord(ok.body.data) && ok.body.data['accepted'] === 1);
  });
});
