import { MS_PER_SECOND } from '#src/constants/time';
import { AcceptanceValidationError } from './AcceptanceValidationError.ts';
import type { FetchLike } from './openApiClientTemplate.ts';
import type { LatencySummary } from './types.ts';

/** Computed latency percentiles in milliseconds. */
export interface LatencyPercentiles {
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
}

/** Configuration for executing a concurrent HTTP acceptance load probe. */
export interface LoadProbeOptions {
  readonly operation: string;
  readonly url: string;
  readonly method: string;
  readonly iterations: number;
  readonly concurrency: number;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly fetchImpl?: FetchLike;
}

function pickPercentile(sorted: ReadonlyArray<number>, pct: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1));

  return Math.round((sorted[idx] ?? 0) * 100) / 100;
}

/**
 * Computes deterministic p50, p95, and p99 latency values (in milliseconds) from sample timings.
 */
export function computeLatencyPercentiles(latenciesMs: ReadonlyArray<number>): LatencyPercentiles {
  if (latenciesMs.length === 0) {
    return { p50Ms: 0, p95Ms: 0, p99Ms: 0 };
  }

  const sorted = [...latenciesMs].sort((a, b) => a - b);

  return {
    p50Ms: pickPercentile(sorted, 50),
    p95Ms: pickPercentile(sorted, 95),
    p99Ms: pickPercentile(sorted, 99),
  };
}

/**
 * Executes a bounded concurrent HTTP load probe and returns a deterministic `LatencySummary`.
 */
export async function runAcceptanceLoadProbe(options: LoadProbeOptions): Promise<LatencySummary> {
  if (!Number.isInteger(options.iterations) || options.iterations <= 0) {
    throw new AcceptanceValidationError({
      code: 'INVALID_ACCEPTANCE_CONFIG',
      message: `Load probe "iterations" must be a positive integer (received ${String(options.iterations)}).`,
    });
  }
  if (!Number.isInteger(options.concurrency) || options.concurrency <= 0) {
    throw new AcceptanceValidationError({
      code: 'INVALID_ACCEPTANCE_CONFIG',
      message: `Load probe "concurrency" must be a positive integer (received ${String(options.concurrency)}).`,
    });
  }

  const fetchFn: FetchLike = options.fetchImpl ?? fetch;
  const latenciesMs: number[] = [];
  let errorCount = 0;
  let nextIndex = 0;
  const startedAt = performance.now();

  const worker = async (): Promise<void> => {
    while (nextIndex < options.iterations) {
      nextIndex += 1;
      const reqStart = performance.now();
      try {
        const res = await fetchFn(options.url, {
          method: options.method,
          ...(options.headers ? { headers: { ...options.headers } } : {}),
          ...(options.body !== undefined ? { body: options.body } : {}),
        });
        if (res.status >= 500 || res.status === 0) {
          errorCount += 1;
        }
      } catch {
        errorCount += 1;
      } finally {
        latenciesMs.push(performance.now() - reqStart);
      }
    }
  };

  const workerCount = Math.min(options.concurrency, options.iterations);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const totalSec = Math.max(0.001, (performance.now() - startedAt) / MS_PER_SECOND);
  const percentiles = computeLatencyPercentiles(latenciesMs);

  return {
    operation: options.operation,
    sampleCount: latenciesMs.length,
    ...percentiles,
    rps: Math.round((latenciesMs.length / totalSec) * 100) / 100,
    errorCount,
    errorRatePct: Math.round((errorCount / latenciesMs.length) * 10000) / 100,
  };
}
