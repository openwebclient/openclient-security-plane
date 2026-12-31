import { INGEST_ACCEPTANCE_ERROR_CODES } from '#contracts/index';
import { IngestAcceptanceError } from './IngestAcceptanceError.ts';

/** Parses an optional numeric environment variable, throwing on non-finite values. */
export function parseEnvNumber(raw: string | undefined, key: string): number | undefined {
  if (raw === undefined || raw.trim() === '') return undefined;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
      message: `Invalid numeric environment variable ${key}: "${raw}".`,
      issues: [{ path: key, message: 'Must be a finite number' }],
    });
  }
  return parsed;
}

/** Parses an optional boolean environment variable ("true" or "false"). */
export function parseEnvBoolean(raw: string | undefined, key: string): boolean | undefined {
  if (raw === undefined || raw.trim() === '') return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  throw new IngestAcceptanceError({
    code: INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
    message: `Invalid boolean environment variable ${key}: "${raw}".`,
    issues: [{ path: key, message: 'Must be "true" or "false"' }],
  });
}

/** Ensures a config string field is non-empty after trimming. */
export function assertNonEmptyString(value: string, field: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
      message: `Ingest acceptance config "${field}" must be a non-empty string.`,
      issues: [{ path: field, message: 'Must not be empty' }],
    });
  }
  return trimmed;
}

/** Ensures a config string field is a valid http: or https: URL. */
export function assertHttpUrl(value: string, field: string): string {
  const trimmed = assertNonEmptyString(value, field);
  let parsed: URL;

  try {
    parsed = new URL(trimmed);
  } catch {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
      message: `Ingest acceptance config "${field}" must be a valid URL (received "${trimmed}").`,
      issues: [{ path: field, message: 'Must be a valid http(s) URL' }],
    });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
      message: `Ingest acceptance config "${field}" must use http or https protocol.`,
      issues: [{ path: field, message: 'Protocol must be http: or https:' }],
    });
  }

  return trimmed;
}

/** Ensures a numeric config field is finite and strictly positive. */
export function assertPositiveNumber(value: number, field: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
      message: `Ingest acceptance config "${field}" must be > 0 (received ${String(value)}).`,
      issues: [{ path: field, message: 'Must be > 0' }],
    });
  }
}

/** Ensures a numeric config field is an integer >= 0. */
export function assertNonNegativeInteger(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
      message: `Ingest acceptance config "${field}" must be a non-negative integer (received ${String(value)}).`,
      issues: [{ path: field, message: 'Must be an integer >= 0' }],
    });
  }
}
