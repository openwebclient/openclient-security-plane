/** Schema version for catalog & search payloads. */
export const CATALOG_SCHEMA_VERSION = '1.0.0' as const;

/** Canonical media types supported by the catalog facade. */
export const CATALOG_MEDIA_TYPES = Object.freeze({
  MOVIE: 'movie',
  SERIES: 'series',
  EPISODE: 'episode',
  LIVE: 'live',
  TRAILER: 'trailer',
} as const);

/** Union of canonical catalog media type values. */
export type CatalogMediaType = (typeof CATALOG_MEDIA_TYPES)[keyof typeof CATALOG_MEDIA_TYPES];

/** Lifecycle availability statuses for catalog items. */
export const CATALOG_AVAILABILITY_STATUS = Object.freeze({
  PUBLISHED: 'published',
  COMING_SOON: 'coming_soon',
  ARCHIVED: 'archived',
} as const);

/** Union of catalog availability status values. */
export type CatalogAvailabilityStatus =
  (typeof CATALOG_AVAILABILITY_STATUS)[keyof typeof CATALOG_AVAILABILITY_STATUS];

/** Supported sort fields for catalog search queries. */
export const CATALOG_SEARCH_SORT_FIELDS = Object.freeze({
  RELEVANCE: 'relevance',
  POPULARITY: 'popularity',
  RELEASE_YEAR: 'releaseYear',
  UPDATED_AT: 'updatedAt',
} as const);

/** Union of catalog search sort field values. */
export type CatalogSearchSortField =
  (typeof CATALOG_SEARCH_SORT_FIELDS)[keyof typeof CATALOG_SEARCH_SORT_FIELDS];

/** Supported sort directions for catalog search queries. */
export const CATALOG_SORT_ORDERS = Object.freeze({
  ASC: 'asc',
  DESC: 'desc',
} as const);

/** Union of catalog sort order values. */
export type CatalogSortOrder = (typeof CATALOG_SORT_ORDERS)[keyof typeof CATALOG_SORT_ORDERS];

/** Machine-readable error codes emitted by the catalog & search facade. */
export const CATALOG_ERROR_CODES = Object.freeze({
  INVALID_INPUT: 'INVALID_CATALOG_INPUT',
  INVALID_LOCALE: 'INVALID_CATALOG_LOCALE',
  INVALID_CURSOR: 'INVALID_SEARCH_CURSOR',
  NOT_FOUND: 'CATALOG_ITEM_NOT_FOUND',
} as const);

/** Union of catalog error code values. */
export type CatalogErrorCode = (typeof CATALOG_ERROR_CODES)[keyof typeof CATALOG_ERROR_CODES];

/** Audit event types emitted by catalog & search mutations. */
export const CATALOG_SEARCH_AUDIT_EVENTS = Object.freeze({
  ITEM_UPSERTED: 'CATALOG_ITEM_UPSERTED',
  ITEM_DELETED: 'CATALOG_ITEM_DELETED',
  SEARCH_EXECUTED: 'CATALOG_SEARCH_EXECUTED',
} as const);

/** Hard bounds and safe defaults for catalog & search operations. */
export const CATALOG_SEARCH_LIMITS = Object.freeze({
  defaultLimit: 20,
  maxLimit: 100,
  maxQueryLength: 200,
  maxGenres: 20,
  maxTags: 30,
  defaultLocale: 'en-US',
  defaultCacheMaxAgeSec: 60,
} as const);
