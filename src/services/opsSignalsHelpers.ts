import { redactSensitiveFields } from '#src/crypto/tokenUtils';
import {
  buildOpsEmfPayload,
  clampOpsText,
  computeOpsP95,
  OPS_SIGNALS_LIMITS,
} from './opsSignalsEmf.ts';

export { buildOpsEmfPayload, clampOpsText, computeOpsP95, OPS_SIGNALS_LIMITS };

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
  OPS_SIGNAL_KIND_SET.has(value);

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
  readonly errorCountsByCode: Readonly<Record<string, number>>;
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

const ERR_CODE_RE = /^(?:ERR-[A-Z0-9]+-[A-Z0-9]+|BEX-[A-Z0-9-]+)$/;
const CORR_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Scrubs URLs, bearer/JWT tokens, query secrets, and emails from untrusted telemetry strings. */
export function scrubOpsPiiText(val: unknown): string {
  const scrubbed = String(val ?? '')
    .replace(/(?:https?|wss?):\/\/[^\s"'<>]+/gi, '[REDACTED_URL]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)?\b/g, '[REDACTED_JWT]')
    .replace(/([?&](?:api_key|token|access_token|secret|password|key)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]');
  return clampOpsText(scrubbed);
}

function scrubAttrValue(val: unknown): unknown {
  if (typeof val === 'string') return scrubOpsPiiText(val);
  if (Array.isArray(val)) return val.slice(0, 20).map(scrubAttrValue);
  if (isPlainRecord(val)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = scrubAttrValue(v);
    }
    return Object.freeze(out);
  }
  return val;
}

function extractIndexedErrorCode(raw: Record<string, unknown>, rawAttrs: unknown): string | undefined {
  const candidate = raw['errorCode'] ?? (isPlainRecord(rawAttrs) ? rawAttrs['errorCode'] : undefined);
  if (typeof candidate !== 'string') return undefined;
  const normalized = candidate.trim().toUpperCase();
  return ERR_CODE_RE.test(normalized) ? normalized : undefined;
}

function extractIndexedCorrelationId(raw: Record<string, unknown>, rawAttrs: unknown): string | undefined {
  const candidate = raw['correlationId'] ?? (isPlainRecord(rawAttrs) ? rawAttrs['correlationId'] : undefined);
  if (typeof candidate !== 'string') return undefined;
  const trimmed = candidate.trim();
  return CORR_ID_RE.test(trimmed) ? trimmed : undefined;
}

/** Validates and narrows a raw operational signal kind string. */
export function parseOpsSignalKind(val: unknown): OpsSignalKind | null {
  return isOpsSignalKind(val) ? val : null;
}

/** Sanitizes one untrusted operational signal payload into a frozen `OpsSignalEvent`. */
export function sanitizeOpsSignalEvent(
  raw: Record<string, unknown>,
  defaultTarget: string,
  defaultSession: string,
): OpsSignalEvent | null {
  const kind = parseOpsSignalKind(raw['kind']);
  if (!kind) return null;

  const name = scrubOpsPiiText(raw['name'] || kind);
  const rawValue = raw['value'];
  const value = typeof rawValue === 'number' && Number.isFinite(rawValue) ? rawValue : undefined;
  const rawAttrs = raw['attrs'];
  const attrs = isPlainRecord(rawAttrs)
    ? (scrubAttrValue(redactSensitiveFields(rawAttrs)) as Record<string, unknown>)
    : undefined;

  const rawTs = raw['timestamp'];
  const rawRoute = raw['route'];
  const rawTarget = raw['targetId'];
  const rawSession = raw['sessionId'];

  const sessionVal = typeof rawSession === 'string' ? scrubOpsPiiText(rawSession) : defaultSession || undefined;
  const errorCode = kind === OPS_SIGNAL_KINDS.RUNTIME_ERROR ? extractIndexedErrorCode(raw, rawAttrs) : undefined;
  const correlationId = extractIndexedCorrelationId(raw, rawAttrs);

  return Object.freeze({
    kind,
    name,
    timestamp: typeof rawTs === 'number' && rawTs > 0 ? rawTs : Date.now(),
    ...(value !== undefined ? { value } : {}),
    ...(typeof rawRoute === 'string' ? { route: scrubOpsPiiText(rawRoute) } : {}),
    targetId: typeof rawTarget === 'string' ? scrubOpsPiiText(rawTarget) : defaultTarget,
    ...(sessionVal !== undefined ? { sessionId: sessionVal } : {}),
    ...(errorCode !== undefined ? { errorCode } : {}),
    ...(correlationId !== undefined ? { correlationId } : {}),
    ...(attrs !== undefined ? { attrs } : {}),
  });
}
