import {
  MAX_INGRESS_BODY_BYTES,
  PAYLOAD_TOO_LARGE_ERROR_NAME,
} from '#src/ports/httpIngressPort';

/** Maximum HTTP request body size accepted by API Gateway Lambda handlers (64 KB). */
export const MAX_HTTP_BODY_BYTES = MAX_INGRESS_BODY_BYTES;

/** Sentinel error name used to classify 413 Payload Too Large framing violations. */
export const PAYLOAD_TOO_LARGE_CODE = PAYLOAD_TOO_LARGE_ERROR_NAME;

/** Type guard verifying an unknown decoded JSON value is a non-null plain object. */
export function isPlainJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Lowercases incoming HTTP header keys for deterministic header lookups. */
export function normalizeApiGatewayHeaders(
  raw: Readonly<Record<string, string | undefined>> | undefined,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  if (!raw) return out;

  for (const [key, value] of Object.entries(raw)) {
    out[key.toLowerCase()] = value;
  }

  return out;
}

/** Decodes, size-bounds (64 KB), and JSON-parses an API Gateway HTTP API v2 event body. */
export function parseApiGatewayBody(
  body: string | null | undefined,
  isBase64?: boolean,
): Record<string, unknown> | null {
  if (!body || !body.trim()) return null;

  const decoded = isBase64 ? Buffer.from(body, 'base64').toString('utf8') : body;
  if (Buffer.byteLength(decoded, 'utf8') > MAX_HTTP_BODY_BYTES) {
    const err = new RangeError('Request body exceeds 64KB limit.');
    err.name = PAYLOAD_TOO_LARGE_CODE;
    throw err;
  }

  const parsed: unknown = JSON.parse(decoded);

  return isPlainJsonObject(parsed) ? parsed : null;
}
