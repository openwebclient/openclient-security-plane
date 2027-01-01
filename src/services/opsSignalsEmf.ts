/** Permitted client operational signal categories accepted by `POST /v1/ops/signals`. */
export const OPS_SIGNAL_KINDS = Object.freeze({
  WEB_VITAL: 'web_vital',
  PLAYBACK_QOE: 'playback_qoe',
  ROUTE_VIEW: 'route_view',
  RUNTIME_ERROR: 'runtime_error',
  MEMORY_SNAPSHOT: 'memory_snapshot',
  CUSTOM: 'custom',
} as const);

/** Permitted client operational signal categories accepted by `POST /v1/ops/signals`. */
export type OpsSignalKind = (typeof OPS_SIGNAL_KINDS)[keyof typeof OPS_SIGNAL_KINDS];

const OPS_SIGNAL_KIND_SET: ReadonlySet<unknown> = new Set(Object.values(OPS_SIGNAL_KINDS));

/** Runtime type guard for `OpsSignalKind`. */
export const isOpsSignalKind = (value: unknown): value is OpsSignalKind =>
  typeof value === 'string' && OPS_SIGNAL_KIND_SET.has(value);

/** Sanitized key-value attributes attached to an operational signal event. */
export interface OpsSignalAttrs {
  readonly [key: string]: unknown;
}

/** Untrusted raw operational signal payload accepted prior to sanitization. */
export interface RawOpsSignalInput {
  readonly kind?: unknown;
  readonly name?: unknown;
  readonly timestamp?: unknown;
  readonly value?: unknown;
  readonly route?: unknown;
  readonly targetId?: unknown;
  readonly sessionId?: unknown;
  readonly errorCode?: unknown;
  readonly correlationId?: unknown;
  readonly attrs?: unknown;
  readonly [key: string]: unknown;
}

/** Single sanitized operational signal event emitted by a browser or Smart TV client. */
export interface OpsSignalEvent {
  readonly kind: OpsSignalKind;
  readonly name: string;
  readonly timestamp: number;
  readonly value?: number;
  readonly route?: string;
  readonly targetId?: string;
  readonly sessionId?: string;
  readonly errorCode?: string;
  readonly correlationId?: string;
  readonly attrs?: OpsSignalAttrs;
}

/** Batched ingest payload accepted at `POST /v1/ops/signals`. */
export interface OpsSignalsBatchInput {
  readonly app?: string;
  readonly targetId?: string;
  readonly sessionId?: string;
  readonly events: ReadonlyArray<RawOpsSignalInput>;
}

/** Result returned to the client after sanitizing and recording a batch. */
export interface OpsSignalsIngestResult {
  readonly accepted: number;
  readonly dropped: number;
  readonly emfEmitted: boolean;
}

/** Aggregated live operational metrics snapshot served by `GET /v1/ops/signals/summary`. */
export interface OpsSignalsSummary {
  readonly totalIngested: number;
  readonly totalDropped: number;
  readonly retainedCount: number;
  readonly countsByKind: Readonly<Record<OpsSignalKind, number>>;
  readonly routeViews: Readonly<Record<string, number>>;
  readonly errorCount: number;
  readonly errorCountsByCode: Readonly<Record<string, number>>;
  readonly lcpP95Ms: number | null;
  readonly playbackStartupP95Ms: number | null;
  readonly latestMemory: {
    readonly mountedComponents: number;
    readonly reclaimedRegions: number;
    readonly jsHeapUsedMb: number | null;
  } | null;
}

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
