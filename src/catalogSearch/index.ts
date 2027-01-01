export { CatalogSearchError } from './CatalogSearchError.ts';
export { CatalogSearchService } from './CatalogSearchService.ts';
export {
  isCatalogAvailabilityStatus,
  isCatalogErrorCode,
  isCatalogItemInput,
  isCatalogMediaType,
  isCatalogSearchQuery,
  isCatalogSearchSortField,
  isCatalogSortOrder,
  isLocalizedCatalogFields,
} from './catalogSearchGuards.ts';
export { normalizeLocaleTag, normalizeLocalizedMap, resolveLocalizedFields } from './catalogSearchLocale.ts';
export { compareHits, computeRelevanceScore, toSearchHit } from './catalogSearchScoring.ts';
export {
  buildQueryFingerprint,
  computeCatalogETag,
  decodeSearchCursor,
  encodeSearchCursor,
  matchesIfNoneMatch,
  type SearchCursorPayload,
} from './catalogSearchPagination.ts';
export {
  CATALOG_AVAILABILITY_STATUS,
  CATALOG_ERROR_CODES,
  CATALOG_MEDIA_TYPES,
  CATALOG_SCHEMA_VERSION,
  CATALOG_SEARCH_AUDIT_EVENTS,
  CATALOG_SEARCH_LIMITS,
  CATALOG_SEARCH_SORT_FIELDS,
  CATALOG_SORT_ORDERS,
  type CatalogAvailabilityStatus,
  type CatalogErrorCode,
  type CatalogItemInput,
  type CatalogItemResponse,
  type CatalogMediaType,
  type CatalogSearchBackendPort,
  type CatalogSearchHit,
  type CatalogSearchQuery,
  type CatalogSearchResponse,
  type CatalogSearchSortField,
  type CatalogSortOrder,
  type LocalizedCatalogFields,
  type NormalizedCatalogItem,
} from './catalogSearchTypes.ts';
export {
  assertValidIdentifier,
  normalizeCatalogItemInput,
  validateSearchQuery,
  type ValidatedSearchParams,
} from './catalogSearchValidation.ts';
export { runCatalogSearchCli, type CatalogSearchCliResult } from './cli.ts';
export {
  CATALOG_ITEM_SK_PREFIX,
  CATALOG_PK_PREFIX,
  DynamoCatalogSearchStore,
  toCatalogItemSk,
  toCatalogPk,
} from './DynamoCatalogSearchStore.ts';
export { CATALOG_ITEM_INPUT_SCHEMA, CATALOG_SEARCH_QUERY_SCHEMA } from './schemas.ts';
