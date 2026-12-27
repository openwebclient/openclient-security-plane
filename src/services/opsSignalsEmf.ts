/** Hard limits preventing abuse or denial-of-wallet log inflation. */
export const OPS_SIGNALS_LIMITS = Object.freeze({
  maxBatchEvents: 50,
  maxPayloadBytes: 32_768,
  maxRetainedEvents: 500,
  maxStringLen: 160,
});

/** Trims and bounds string lengths to prevent log inflation. */
export function clampOpsText(val: unknown): string {
  return String(val ?? '').trim().slice(0, OPS_SIGNALS_LIMITS.maxStringLen);
}

/** Computes the 95th percentile rounded to two decimal places, or `null` when empty. */
export function computeOpsP95(values: ReadonlyArray<number>): number | null {
  if (values.length === 0) return null;

  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));

  return Math.round((sorted[idx] ?? 0) * 100) / 100;
}

/** Builds an AWS CloudWatch Embedded Metric Format (EMF) payload for a sanitized signal batch. */
export function buildOpsEmfPayload(
  stage: string,
  app: string,
  accepted: number,
  errors: number,
  lcpMs: number | null,
): Record<string, unknown> {
  const metrics: Array<{ Name: string; Unit: string }> = [
    { Name: 'SignalsIngested', Unit: 'Count' },
    { Name: 'ClientErrors', Unit: 'Count' },
  ];
  const record: Record<string, unknown> = {
    _aws: {
      Timestamp: Date.now(),
      CloudWatchMetrics: [{ Namespace: `OpenClient/OpsSignals/${stage}`, Dimensions: [['App']], Metrics: metrics }],
    },
    App: app,
    SignalsIngested: accepted,
    ClientErrors: errors,
  };

  if (lcpMs !== null) {
    metrics.push({ Name: 'LargestContentfulPaintMs', Unit: 'Milliseconds' });
    record['LargestContentfulPaintMs'] = lcpMs;
  }

  return record;
}
