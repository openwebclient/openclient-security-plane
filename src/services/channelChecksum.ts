import crypto from 'node:crypto';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  if (!isPlainRecord(value)) return value;

  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) {
    sorted[key] = canonicalizeValue(value[key]);
  }

  return sorted;
}

/** Computes a deterministic SHA-256 hex digest over a canonicalized JSON payload. */
export function computeCanonicalChecksum(value: unknown): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalizeValue(value)), 'utf8')
    .digest('hex');
}

/** Predicate detecting HTTP `410 Gone` or AWS API Gateway WebSocket `GoneException` errors. */
export function isGoneError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;

  const statusCode = 'statusCode' in err ? err.statusCode : undefined;
  const code = 'code' in err ? err.code : undefined;
  const resolved = statusCode ?? code;

  return resolved === 410 || resolved === 'GoneException';
}
