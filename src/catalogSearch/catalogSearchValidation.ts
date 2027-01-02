import { SAFE_IDENTIFIER_128_PATTERN } from '#src/constants/index';
import { CatalogSearchError } from './CatalogSearchError.ts';
import { normalizeLocaleTag, normalizeLocalizedMap } from './catalogSearchLocale.ts';
import {
  CATALOG_AVAILABILITY_STATUS,
  CATALOG_ERROR_CODES,
  CATALOG_SCHEMA_VERSION,
  CATALOG_SEARCH_LIMITS,
  CATALOG_SEARCH_SORT_FIELDS,
  CATALOG_SORT_ORDERS,
  type CatalogAvailabilityStatus,
  type CatalogItemInput,
  type CatalogMediaType,
  type CatalogSearchQuery,
  type CatalogSearchSortField,
  type CatalogSortOrder,
  type NormalizedCatalogItem,
} from './catalogSearchTypes.ts';

/** Validated and normalized catalog search parameters. */
export interface ValidatedSearchParams {
  readonly tenantId: string;
  readonly queryText: string;
  readonly locale: string;
  readonly mediaType?: CatalogMediaType | undefined;
  readonly availabilityStatus?: CatalogAvailabilityStatus | undefined;
  readonly genre?: string | undefined;
  readonly minReleaseYear?: number | undefined;
  readonly maxReleaseYear?: number | undefined;
  readonly sortBy: CatalogSearchSortField;
  readonly sortOrder: CatalogSortOrder;
  readonly limit: number;
  readonly cursor?: string | undefined;
  readonly ifNoneMatch?: string | undefined;
}

/** Validates a tenant/item identifier against safe bounded characters. */
export function assertValidIdentifier(value: string, fieldName: string): string {
  const trimmed = value.trim();
  if (!SAFE_IDENTIFIER_128_PATTERN.test(trimmed)) {
    throw new CatalogSearchError(
      CATALOG_ERROR_CODES.INVALID_INPUT,
      `Invalid ${fieldName}: must be 1-128 alphanumeric, '.', '_', ':', or '-' characters.`,
      400,
    );
  }
  return trimmed;
}

/** Validates and normalizes a `CatalogItemInput` into a canonical `NormalizedCatalogItem`. */
export function normalizeCatalogItemInput(
  input: CatalogItemInput,
  nowEpochSec: number,
  existingCreatedAt?: number,
): NormalizedCatalogItem {
  const tenantId = assertValidIdentifier(input.tenantId, 'tenantId');
  const itemId = assertValidIdentifier(input.itemId, 'itemId');
  const defaultLocale = normalizeLocaleTag(input.defaultLocale);
  const localized = normalizeLocalizedMap(input.localized, defaultLocale);

  if (!Number.isInteger(input.releaseYear) || input.releaseYear < 1888 || input.releaseYear > 2100) {
    throw new CatalogSearchError(CATALOG_ERROR_CODES.INVALID_INPUT, `Invalid releaseYear ${input.releaseYear}: must be 1888-2100.`, 400);
  }
  if (!Number.isFinite(input.durationSeconds) || input.durationSeconds < 0) {
    throw new CatalogSearchError(CATALOG_ERROR_CODES.INVALID_INPUT, 'durationSeconds must be a non-negative finite number.', 400);
  }
  if (!Number.isFinite(input.popularityScore) || input.popularityScore < 0 || input.popularityScore > 1_000_000) {
    throw new CatalogSearchError(CATALOG_ERROR_CODES.INVALID_INPUT, 'popularityScore must be between 0 and 1000000.', 400);
  }

  const maturityRating = input.maturityRating.trim();
  if (maturityRating.length === 0) {
    throw new CatalogSearchError(CATALOG_ERROR_CODES.INVALID_INPUT, 'maturityRating must be non-empty.', 400);
  }

  const updatedAtEpochSec = input.updatedAtEpochSec ?? nowEpochSec;

  return Object.freeze({
    schemaVersion: CATALOG_SCHEMA_VERSION,
    tenantId,
    itemId,
    mediaType: input.mediaType,
    defaultLocale,
    localized,
    releaseYear: input.releaseYear,
    maturityRating,
    durationSeconds: Math.round(input.durationSeconds),
    popularityScore: Number(input.popularityScore.toFixed(4)),
    availabilityStatus: input.availabilityStatus ?? CATALOG_AVAILABILITY_STATUS.PUBLISHED,
    createdAtEpochSec: existingCreatedAt ?? updatedAtEpochSec,
    updatedAtEpochSec,
  });
}

/** Validates and normalizes a `CatalogSearchQuery` with deterministic defaults. */
export function validateSearchQuery(raw: CatalogSearchQuery): ValidatedSearchParams {
  const tenantId = assertValidIdentifier(raw.tenantId, 'tenantId');
  const queryText = (raw.query ?? '').trim();
  if (queryText.length > CATALOG_SEARCH_LIMITS.maxQueryLength) {
    throw new CatalogSearchError(CATALOG_ERROR_CODES.INVALID_INPUT, `Search query exceeds max length of ${CATALOG_SEARCH_LIMITS.maxQueryLength}.`, 400);
  }

  const locale = normalizeLocaleTag(raw.locale ?? CATALOG_SEARCH_LIMITS.defaultLocale);
  const limit = raw.limit ?? CATALOG_SEARCH_LIMITS.defaultLimit;
  if (!Number.isInteger(limit) || limit < 1 || limit > CATALOG_SEARCH_LIMITS.maxLimit) {
    throw new CatalogSearchError(CATALOG_ERROR_CODES.INVALID_INPUT, `limit must be an integer between 1 and ${CATALOG_SEARCH_LIMITS.maxLimit}.`, 400);
  }

  if (raw.minReleaseYear !== undefined && raw.maxReleaseYear !== undefined && raw.minReleaseYear > raw.maxReleaseYear) {
    throw new CatalogSearchError(CATALOG_ERROR_CODES.INVALID_INPUT, 'minReleaseYear cannot exceed maxReleaseYear.', 400);
  }

  return {
    tenantId,
    queryText,
    locale,
    mediaType: raw.mediaType,
    availabilityStatus: raw.availabilityStatus,
    genre: raw.genre?.trim().toLowerCase() || undefined,
    minReleaseYear: raw.minReleaseYear,
    maxReleaseYear: raw.maxReleaseYear,
    sortBy: raw.sortBy ?? (queryText.length > 0 ? CATALOG_SEARCH_SORT_FIELDS.RELEVANCE : CATALOG_SEARCH_SORT_FIELDS.POPULARITY),
    sortOrder: raw.sortOrder ?? CATALOG_SORT_ORDERS.DESC,
    limit,
    cursor: raw.cursor?.trim() || undefined,
    ifNoneMatch: raw.ifNoneMatch,
  };
}
