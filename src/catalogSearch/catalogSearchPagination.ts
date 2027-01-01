import { createHash } from 'node:crypto';
import { CatalogSearchError } from './CatalogSearchError.ts';
import { CATALOG_ERROR_CODES } from './catalogSearchTypes.ts';

/** Internal payload encoded inside opaque search pagination cursors. */
export interface SearchCursorPayload {
  readonly v: 1;
  readonly fp: string;
  readonly offset: number;
}

/**
 * Computes a deterministic SHA-256 fingerprint for query parameters excluding cursor/ETag.
 */
export function buildQueryFingerprint(params: Record<string, unknown>): string {
  const sortedKeys = Object.keys(params).sort();
  const canonical: Record<string, unknown> = {};
  for (const key of sortedKeys) {
    if (params[key] !== undefined) {
      canonical[key] = params[key];
    }
  }
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex').slice(0, 16);
}

/** Encodes a deterministic base64url pagination cursor bound to a query fingerprint. */
export function encodeSearchCursor(fingerprint: string, offset: number): string {
  const payload: SearchCursorPayload = { v: 1, fp: fingerprint, offset };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

/** Decodes and validates a search pagination cursor against the expected query fingerprint. */
export function decodeSearchCursor(cursor: string, expectedFingerprint: string): number {
  let parsed: unknown;
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    parsed = JSON.parse(raw);
  } catch {
    throw new CatalogSearchError(CATALOG_ERROR_CODES.INVALID_CURSOR, 'Malformed search cursor.', 400);
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new CatalogSearchError(CATALOG_ERROR_CODES.INVALID_CURSOR, 'Invalid search cursor structure.', 400);
  }

  const record = parsed as Record<string, unknown>;
  if (
    record['v'] !== 1 ||
    typeof record['fp'] !== 'string' ||
    typeof record['offset'] !== 'number' ||
    !Number.isInteger(record['offset']) ||
    record['offset'] < 0
  ) {
    throw new CatalogSearchError(CATALOG_ERROR_CODES.INVALID_CURSOR, 'Invalid search cursor fields.', 400);
  }

  if (record['fp'] !== expectedFingerprint) {
    throw new CatalogSearchError(
      CATALOG_ERROR_CODES.INVALID_CURSOR,
      'Search cursor does not match query parameters.',
      400,
    );
  }

  return record['offset'];
}

/** Computes a deterministic strong quoted ETag for any canonical JSON-serializable payload. */
export function computeCatalogETag(payload: unknown): string {
  const digest = createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 32);
  return `"${digest}"`;
}

function normalizeEtagToken(token: string): string {
  const trimmed = token.trim();
  return trimmed.startsWith('W/') ? trimmed.slice(2).trim() : trimmed;
}

/** Checks whether an HTTP `If-None-Match` header value matches the current ETag. */
export function matchesIfNoneMatch(ifNoneMatch: string | undefined, currentEtag: string): boolean {
  if (!ifNoneMatch || ifNoneMatch.trim().length === 0) return false;
  const trimmed = ifNoneMatch.trim();
  if (trimmed === '*') return true;

  const target = normalizeEtagToken(currentEtag);
  return trimmed.split(',').some((candidate) => normalizeEtagToken(candidate) === target);
}
