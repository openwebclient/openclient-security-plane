import {
  CATALOG_AVAILABILITY_STATUS,
  CATALOG_ERROR_CODES,
  CATALOG_MEDIA_TYPES,
  CATALOG_SEARCH_SORT_FIELDS,
  CATALOG_SORT_ORDERS,
  type CatalogAvailabilityStatus,
  type CatalogErrorCode,
  type CatalogItemInput,
  type CatalogMediaType,
  type CatalogSearchQuery,
  type CatalogSearchSortField,
  type CatalogSortOrder,
  type LocalizedCatalogFields,
} from './catalogSearchTypes.ts';

const MEDIA_TYPE_VALUES: ReadonlySet<string> = new Set(Object.values(CATALOG_MEDIA_TYPES));
const AVAILABILITY_VALUES: ReadonlySet<string> = new Set(Object.values(CATALOG_AVAILABILITY_STATUS));
const SORT_FIELD_VALUES: ReadonlySet<string> = new Set(Object.values(CATALOG_SEARCH_SORT_FIELDS));
const SORT_ORDER_VALUES: ReadonlySet<string> = new Set(Object.values(CATALOG_SORT_ORDERS));
const ERROR_CODE_VALUES: ReadonlySet<string> = new Set(Object.values(CATALOG_ERROR_CODES));

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

/** Type guard for canonical catalog media types. */
export function isCatalogMediaType(value: unknown): value is CatalogMediaType {
  return typeof value === 'string' && MEDIA_TYPE_VALUES.has(value);
}

/** Type guard for catalog availability statuses. */
export function isCatalogAvailabilityStatus(value: unknown): value is CatalogAvailabilityStatus {
  return typeof value === 'string' && AVAILABILITY_VALUES.has(value);
}

/** Type guard for catalog search sort fields. */
export function isCatalogSearchSortField(value: unknown): value is CatalogSearchSortField {
  return typeof value === 'string' && SORT_FIELD_VALUES.has(value);
}

/** Type guard for catalog sort orders. */
export function isCatalogSortOrder(value: unknown): value is CatalogSortOrder {
  return typeof value === 'string' && SORT_ORDER_VALUES.has(value);
}

/** Type guard for catalog error codes. */
export function isCatalogErrorCode(value: unknown): value is CatalogErrorCode {
  return typeof value === 'string' && ERROR_CODE_VALUES.has(value);
}

/** Type guard for localized catalog fields. */
export function isLocalizedCatalogFields(value: unknown): value is LocalizedCatalogFields {
  if (!isPlainObject(value)) return false;
  return (
    isNonEmptyString(value['title']) &&
    typeof value['synopsis'] === 'string' &&
    isStringArray(value['genres']) &&
    isStringArray(value['tags'])
  );
}

/** Type guard for CatalogItemInput payloads. */
export function isCatalogItemInput(value: unknown): value is CatalogItemInput {
  if (!isPlainObject(value)) return false;
  if (
    !isNonEmptyString(value['tenantId']) ||
    !isNonEmptyString(value['itemId']) ||
    !isCatalogMediaType(value['mediaType']) ||
    !isNonEmptyString(value['defaultLocale']) ||
    !isPlainObject(value['localized']) ||
    typeof value['releaseYear'] !== 'number' ||
    !Number.isInteger(value['releaseYear']) ||
    !isNonEmptyString(value['maturityRating']) ||
    typeof value['durationSeconds'] !== 'number' ||
    !Number.isFinite(value['durationSeconds']) ||
    typeof value['popularityScore'] !== 'number' ||
    !Number.isFinite(value['popularityScore'])
  ) {
    return false;
  }

  const entries = Object.entries(value['localized']);
  if (entries.length === 0) return false;
  return entries.every(([locale, fields]) => isNonEmptyString(locale) && isLocalizedCatalogFields(fields));
}

/** Type guard for CatalogSearchQuery payloads. */
export function isCatalogSearchQuery(value: unknown): value is CatalogSearchQuery {
  if (!isPlainObject(value)) return false;
  if (!isNonEmptyString(value['tenantId'])) return false;

  if (value['mediaType'] !== undefined && !isCatalogMediaType(value['mediaType'])) return false;
  if (value['availabilityStatus'] !== undefined && !isCatalogAvailabilityStatus(value['availabilityStatus'])) {
    return false;
  }

  if (value['sortBy'] !== undefined && !isCatalogSearchSortField(value['sortBy'])) return false;
  if (value['sortOrder'] !== undefined && !isCatalogSortOrder(value['sortOrder'])) return false;

  return true;
}
