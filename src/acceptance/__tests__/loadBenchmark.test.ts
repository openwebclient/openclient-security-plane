import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AcceptanceValidationError } from '../AcceptanceValidationError.ts';
import { computeLatencyPercentiles, runAcceptanceLoadProbe } from '../loadBenchmark.ts';
import type { FetchLike } from '../openApiClientTemplate.ts';

describe('loadBenchmark', () => {
  it('computes deterministic p50, p95, and p99 percentiles', () => {
    assert.deepEqual(computeLatencyPercentiles([]), { p50Ms: 0, p95Ms: 0, p99Ms: 0 });

    const samples = Array.from({ length: 100 }, (_, i) => i + 1);
    assert.deepEqual(computeLatencyPercentiles(samples), { p50Ms: 50, p95Ms: 95, p99Ms: 99 });
  });

  it('runs concurrent load probe and counts 5xx/network errors', async () => {
    let count = 0;
    const fakeFetch: FetchLike = async () => {
      count += 1;
      if (count === 3) throw new Error('socket reset');
      if (count === 5) return { status: 503, json: async () => ({}) };

      return { status: 200, json: async () => ({ ok: true }) };
    };

    const summary = await runAcceptanceLoadProbe({
      operation: 'GET /healthz',
      url: 'http://127.0.0.1:4190/healthz',
      method: 'GET',
      iterations: 10,
      concurrency: 3,
      fetchImpl: fakeFetch,
    });

    assert.equal(summary.sampleCount, 10);
    assert.equal(summary.errorCount, 2);
    assert.equal(summary.errorRatePct, 20);
    assert.ok(summary.rps > 0);
  });

  it('rejects invalid iterations or concurrency', async () => {
    await assert.rejects(
      () => runAcceptanceLoadProbe({
        operation: 'bad',
        url: 'http://127.0.0.1:4190/healthz',
        method: 'GET',
        iterations: 0,
        concurrency: 1,
      }),
      (err: unknown) => err instanceof AcceptanceValidationError && err.code === 'INVALID_ACCEPTANCE_CONFIG',
    );
    await assert.rejects(
      () => runAcceptanceLoadProbe({
        operation: 'bad',
        url: 'http://127.0.0.1:4190/healthz',
        method: 'GET',
        iterations: 5,
        concurrency: 0,
      }),
      (err: unknown) => err instanceof AcceptanceValidationError && err.code === 'INVALID_ACCEPTANCE_CONFIG',
    );
  });
});
