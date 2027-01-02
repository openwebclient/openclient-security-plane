import { EMAIL_ADDRESS_PATTERN } from '#src/constants/index';
import { redactSensitiveFields } from '#src/crypto/tokenUtils';
import {
  buildOpsEmfPayload,
  clampOpsText,
  computeOpsP95,
  isOpsSignalKind,
  OPS_SIGNAL_KINDS,
  OPS_SIGNALS_LIMITS,
  type OpsSignalAttrs,
  type OpsSignalEvent,
  type OpsSignalKind,
  type OpsSignalsBatchInput,
  type OpsSignalsIngestResult,
  type OpsSignalsSummary,
  type RawOpsSignalInput,
} from './opsSignalsEmf.ts';

export {
  buildOpsEmfPayload,
  clampOpsText,
  computeOpsP95,
  isOpsSignalKind,
  OPS_SIGNAL_KINDS,
  OPS_SIGNALS_LIMITS,
  type OpsSignalAttrs,
  type OpsSignalEvent,
  type OpsSignalKind,
  type OpsSignalsBatchInput,
  type OpsSignalsIngestResult,
  type OpsSignalsSummary,
  type RawOpsSignalInput,
};

function isPlainRecord(val: unknown): val is RawOpsSignalInput {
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
    .replace(EMAIL_ADDRESS_PATTERN, '[REDACTED_EMAIL]');
  return clampOpsText(scrubbed);
}

function scrubAttrRecord(record: RawOpsSignalInput): OpsSignalAttrs {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    out[k] = scrubAttrValue(v);
  }
  return Object.freeze(out);
}

function scrubAttrValue(val: unknown): unknown {
  if (typeof val === 'string') return scrubOpsPiiText(val);
  if (Array.isArray(val)) return val.slice(0, 20).map(scrubAttrValue);
  if (isPlainRecord(val)) return scrubAttrRecord(val);
  return val;
}

function extractIndexedField(
  raw: RawOpsSignalInput,
  rawAttrs: unknown,
  field: 'errorCode' | 'correlationId',
  pattern: RegExp,
  uppercase: boolean,
): string | undefined {
  const candidate = raw[field] ?? (isPlainRecord(rawAttrs) ? rawAttrs[field] : undefined);
  if (typeof candidate !== 'string') return undefined;
  const normalized = uppercase ? candidate.trim().toUpperCase() : candidate.trim();
  return pattern.test(normalized) ? normalized : undefined;
}

/** Validates and narrows a raw operational signal kind string. */
export function parseOpsSignalKind(val: unknown): OpsSignalKind | null {
  return isOpsSignalKind(val) ? val : null;
}

/** Sanitizes one untrusted operational signal payload into a frozen `OpsSignalEvent`. */
export function sanitizeOpsSignalEvent(
  raw: RawOpsSignalInput,
  defaultTarget: string,
  defaultSession: string,
): OpsSignalEvent | null {
  const kind = parseOpsSignalKind(raw.kind);
  if (!kind) return null;

  const name = scrubOpsPiiText(raw.name || kind);
  const value = typeof raw.value === 'number' && Number.isFinite(raw.value) ? raw.value : undefined;
  const attrs = isPlainRecord(raw.attrs) ? scrubAttrRecord(redactSensitiveFields(raw.attrs)) : undefined;
  const sessionVal = typeof raw.sessionId === 'string' ? scrubOpsPiiText(raw.sessionId) : defaultSession || undefined;
  const errorCode = kind === OPS_SIGNAL_KINDS.RUNTIME_ERROR
    ? extractIndexedField(raw, raw.attrs, 'errorCode', ERR_CODE_RE, true)
    : undefined;
  const correlationId = extractIndexedField(raw, raw.attrs, 'correlationId', CORR_ID_RE, false);

  return Object.freeze({
    kind,
    name,
    timestamp: typeof raw.timestamp === 'number' && raw.timestamp > 0 ? raw.timestamp : Date.now(),
    ...(value !== undefined ? { value } : {}),
    ...(typeof raw.route === 'string' ? { route: scrubOpsPiiText(raw.route) } : {}),
    targetId: typeof raw.targetId === 'string' ? scrubOpsPiiText(raw.targetId) : defaultTarget,
    ...(sessionVal !== undefined ? { sessionId: sessionVal } : {}),
    ...(errorCode !== undefined ? { errorCode } : {}),
    ...(correlationId !== undefined ? { correlationId } : {}),
    ...(attrs !== undefined ? { attrs } : {}),
  });
}
