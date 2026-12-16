import { redactSensitiveFields } from '../crypto/tokenUtils.ts';

/** Permitted client operational signal categories accepted by `POST /v1/ops/signals`. */
export type OpsSignalKind =
  | 'web_vital'
  | 'playback_qoe'
  | 'route_view'
  | 'runtime_error'
  | 'memory_snapshot'
  | 'custom';

const ALLOWED_KINDS = new Set<string>([
  'web_vital',
  'playback_qoe',
  'route_view',
  'runtime_error',
  'memory_snapshot',
  'custom',
]);

/** Single sanitized operational signal event emitted by a browser or Smart TV client. */
export interface OpsSignalEvent {
  readonly kind: OpsSignalKind;
  readonly name: string;
  readonly timestamp: number;
  readonly value?: number;
  readonly route?: string;
  readonly targetId?: string;
  readonly sessionId?: string;
  readonly attrs?: Readonly<Record<string, unknown>>;
}

/** Batched ingest payload accepted at `POST /v1/ops/signals`. */
export interface OpsSignalsBatchInput {
  readonly app?: string;
  readonly targetId?: string;
  readonly sessionId?: string;
  readonly events: ReadonlyArray<Record<string, unknown>>;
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

function clampText(val: unknown): string {
  return String(val ?? '').trim().slice(0, OPS_SIGNALS_LIMITS.maxStringLen);
}

function computeP95(values: ReadonlyArray<number>): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return Math.round((sorted[idx] ?? 0) * 100) / 100;
}

function buildEmfPayload(stage: string, app: string, accepted: number, errors: number, lcpMs: number | null): Record<string, unknown> {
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
    record.LargestContentfulPaintMs = lcpMs;
  }
  return record;
}

/**
 * Zero-cost (`$0/mo` AWS CloudWatch Free Tier EMF) operational signal ingestion service
 * with strict PII redaction, payload caps, and a bounded in-memory rollup ring buffer.
 */
export class OpsSignalsService {
  private readonly stage: string;
  private readonly emitMetricLog: (line: string) => void;
  private readonly retained: OpsSignalEvent[] = [];
  private totalIngested = 0;
  private totalDropped = 0;

  constructor(stage: string, emitMetricLog?: (line: string) => void) {
    this.stage = stage;
    this.emitMetricLog = emitMetricLog ?? (() => {});
  }

  ingestBatch(input: OpsSignalsBatchInput): OpsSignalsIngestResult {
    const rawEvents = Array.isArray(input.events) ? input.events : [];
    const slice = rawEvents.slice(0, OPS_SIGNALS_LIMITS.maxBatchEvents);
    let dropped = Math.max(0, rawEvents.length - slice.length);
    let accepted = 0;
    let batchErrors = 0;
    let maxLcpMs: number | null = null;

    const appName = clampText(input.app || 'openclient-spa');
    const defaultTarget = clampText(input.targetId || 'unknown');
    const defaultSession = clampText(input.sessionId || '');

    for (const raw of slice) {
      if (!raw || typeof raw !== 'object' || !ALLOWED_KINDS.has(String(raw.kind))) {
        dropped += 1;
        continue;
      }

      const kind = String(raw.kind) as OpsSignalKind;
      const name = clampText(raw.name || kind);
      const value = typeof raw.value === 'number' && Number.isFinite(raw.value) ? raw.value : undefined;
      const attrs = raw.attrs && typeof raw.attrs === 'object'
        ? redactSensitiveFields(raw.attrs as Record<string, unknown>)
        : undefined;

      const sanitized: OpsSignalEvent = Object.freeze({
        kind,
        name,
        timestamp: typeof raw.timestamp === 'number' && raw.timestamp > 0 ? raw.timestamp : Date.now(),
        value,
        route: typeof raw.route === 'string' ? clampText(raw.route) : undefined,
        targetId: typeof raw.targetId === 'string' ? clampText(raw.targetId) : defaultTarget,
        sessionId: typeof raw.sessionId === 'string' ? clampText(raw.sessionId) : defaultSession || undefined,
        attrs,
      });

      if (this.retained.length >= OPS_SIGNALS_LIMITS.maxRetainedEvents) {
        this.retained.shift();
      }
      this.retained.push(sanitized);
      accepted += 1;

      if (kind === 'runtime_error') batchErrors += 1;
      if (kind === 'web_vital' && name.toUpperCase() === 'LCP' && typeof value === 'number') {
        maxLcpMs = maxLcpMs === null ? value : Math.max(maxLcpMs, value);
      }
    }

    this.totalIngested += accepted;
    this.totalDropped += dropped;

    const emfEmitted = accepted > 0;
    if (emfEmitted) {
      this.emitMetricLog(JSON.stringify(buildEmfPayload(this.stage, appName, accepted, batchErrors, maxLcpMs)));
    }

    return Object.freeze({ accepted, dropped, emfEmitted });
  }

  getSummary(): OpsSignalsSummary {
    const countsByKind: Record<OpsSignalKind, number> = {
      web_vital: 0,
      playback_qoe: 0,
      route_view: 0,
      runtime_error: 0,
      memory_snapshot: 0,
      custom: 0,
    };

    const routeViews: Record<string, number> = {};
    const lcpValues: number[] = [];
    const startupValues: number[] = [];
    let latestMemory: OpsSignalsSummary['latestMemory'] = null;

    for (const ev of this.retained) {
      countsByKind[ev.kind] += 1;

      if (ev.kind === 'route_view' && ev.route) {
        routeViews[ev.route] = (routeViews[ev.route] ?? 0) + 1;
      } else if (ev.kind === 'web_vital' && ev.name.toUpperCase() === 'LCP' && typeof ev.value === 'number') {
        lcpValues.push(ev.value);
      } else if (ev.kind === 'playback_qoe' && ev.name === 'startup_ms' && typeof ev.value === 'number') {
        startupValues.push(ev.value);
      } else if (ev.kind === 'memory_snapshot' && ev.attrs) {
        latestMemory = {
          mountedComponents: Number(ev.attrs.mountedComponents ?? 0),
          reclaimedRegions: Number(ev.attrs.reclaimedRegions ?? 0),
          jsHeapUsedMb: typeof ev.attrs.jsHeapUsedMb === 'number' ? ev.attrs.jsHeapUsedMb : null,
        };
      }
    }

    return Object.freeze({
      totalIngested: this.totalIngested,
      totalDropped: this.totalDropped,
      retainedCount: this.retained.length,
      countsByKind: Object.freeze(countsByKind),
      routeViews: Object.freeze(routeViews),
      errorCount: countsByKind.runtime_error,
      lcpP95Ms: computeP95(lcpValues),
      playbackStartupP95Ms: computeP95(startupValues),
      latestMemory,
    });
  }
}
