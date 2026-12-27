import { redactSensitiveFields } from '#src/crypto/tokenUtils';
import {
  buildOpsEmfPayload,
  clampOpsText,
  computeOpsP95,
  OPS_SIGNALS_LIMITS,
} from './opsSignalsEmf.ts';

export { buildOpsEmfPayload, clampOpsText, computeOpsP95, OPS_SIGNALS_LIMITS };

/** Permitted client operational signal categories accepted by `POST /v1/ops/signals`. */
export type OpsSignalKind =
  | 'web_vital'
  | 'playback_qoe'
  | 'route_view'
  | 'runtime_error'
  | 'memory_snapshot'
  | 'custom';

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

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/** Validates and narrows a raw operational signal kind string. */
export function parseOpsSignalKind(val: unknown): OpsSignalKind | null {
  switch (val) {
    case 'web_vital':
    case 'playback_qoe':
    case 'route_view':
    case 'runtime_error':
    case 'memory_snapshot':
    case 'custom':
      return val;
    default:
      return null;
  }
}

/** Sanitizes one untrusted operational signal payload into a frozen `OpsSignalEvent`. */
export function sanitizeOpsSignalEvent(
  raw: Record<string, unknown>,
  defaultTarget: string,
  defaultSession: string,
): OpsSignalEvent | null {
  const kind = parseOpsSignalKind(raw['kind']);
  if (!kind) return null;

  const name = clampOpsText(raw['name'] || kind);
  const rawValue = raw['value'];
  const value = typeof rawValue === 'number' && Number.isFinite(rawValue) ? rawValue : undefined;
  const rawAttrs = raw['attrs'];
  const attrs = isPlainRecord(rawAttrs) ? redactSensitiveFields(rawAttrs) : undefined;

  const rawTs = raw['timestamp'];
  const rawRoute = raw['route'];
  const rawTarget = raw['targetId'];
  const rawSession = raw['sessionId'];
  const sessionVal = typeof rawSession === 'string' ? clampOpsText(rawSession) : defaultSession || undefined;

  return Object.freeze({
    kind,
    name,
    timestamp: typeof rawTs === 'number' && rawTs > 0 ? rawTs : Date.now(),
    ...(value !== undefined ? { value } : {}),
    ...(typeof rawRoute === 'string' ? { route: clampOpsText(rawRoute) } : {}),
    targetId: typeof rawTarget === 'string' ? clampOpsText(rawTarget) : defaultTarget,
    ...(sessionVal !== undefined ? { sessionId: sessionVal } : {}),
    ...(attrs !== undefined ? { attrs } : {}),
  });
}
