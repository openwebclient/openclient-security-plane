import type {
  CatalogAvailabilityStatus,
  CatalogMediaType,
  CatalogSearchSortField,
  CatalogSortOrder,
} from './catalogSearchConstants.ts';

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
  type CatalogMediaType,
  type CatalogSearchSortField,
  type CatalogSortOrder,
} from './catalogSearchConstants.ts';

/** Locale-specific metadata fields for a catalog item. */
export interface LocalizedCatalogFields {
  readonly title: string;
  readonly synopsis: string;
  readonly genres: readonly string[];
  readonly tags: readonly string[];
}

/** Input payload accepted when upserting a catalog item. */
export interface CatalogItemInput {
  readonly tenantId: string;
  readonly itemId: string;
  readonly mediaType: CatalogMediaType;
  readonly defaultLocale: string;
  readonly localized: Readonly<Record<string, LocalizedCatalogFields>>;
  readonly releaseYear: number;
  readonly maturityRating: string;
  readonly durationSeconds: number;
  readonly popularityScore: number;
  readonly availabilityStatus?: CatalogAvailabilityStatus | undefined;
  readonly updatedAtEpochSec?: number | undefined;
}

/** Normalized, persisted catalog item with lossless localized metadata. */
export interface NormalizedCatalogItem {
  readonly schemaVersion: string;
  readonly tenantId: string;
  readonly itemId: string;
  readonly mediaType: CatalogMediaType;
  readonly defaultLocale: string;
  readonly localized: Readonly<Record<string, LocalizedCatalogFields>>;
  readonly releaseYear: number;
  readonly maturityRating: string;
  readonly durationSeconds: number;
  readonly popularityScore: number;
  readonly availabilityStatus: CatalogAvailabilityStatus;
  readonly createdAtEpochSec: number;
  readonly updatedAtEpochSec: number;
}

/** Query parameters for executing a catalog search. */
export interface CatalogSearchQuery {
  readonly tenantId: string;
  readonly query?: string | undefined;
  readonly locale?: string | undefined;
  readonly mediaType?: CatalogMediaType | undefined;
  readonly availabilityStatus?: CatalogAvailabilityStatus | undefined;
  readonly genre?: string | undefined;
  readonly minReleaseYear?: number | undefined;
  readonly maxReleaseYear?: number | undefined;
  readonly sortBy?: CatalogSearchSortField | undefined;
  readonly sortOrder?: CatalogSortOrder | undefined;
  readonly limit?: number | undefined;
  readonly cursor?: string | undefined;
  readonly ifNoneMatch?: string | undefined;
}

/** Resolved, locale-aware search hit returned in search and item responses. */
export interface CatalogSearchHit {
  readonly itemId: string;
  readonly tenantId: string;
  readonly mediaType: CatalogMediaType;
  readonly requestedLocale: string;
  readonly resolvedLocale: string;
  readonly title: string;
  readonly synopsis: string;
  readonly genres: readonly string[];
  readonly tags: readonly string[];
  readonly releaseYear: number;
  readonly maturityRating: string;
  readonly durationSeconds: number;
  readonly popularityScore: number;
  readonly availabilityStatus: CatalogAvailabilityStatus;
  readonly relevanceScore: number;
  readonly updatedAtEpochSec: number;
}

/** Paginated, ETag-enabled response returned by `CatalogSearchService.search`. */
export interface CatalogSearchResponse {
  readonly schemaVersion: string;
  readonly notModified: boolean;
  readonly etag: string;
  readonly cacheControl: string;
  readonly requestedLocale: string;
  readonly totalMatches: number;
  readonly items: readonly CatalogSearchHit[];
  readonly nextCursor?: string | undefined;
}

/** Conditional response returned by `CatalogSearchService.getItem`. */
export interface CatalogItemResponse {
  readonly schemaVersion: string;
  readonly notModified: boolean;
  readonly etag: string;
  readonly cacheControl: string;
  readonly item?: NormalizedCatalogItem | undefined;
  readonly resolvedView?: CatalogSearchHit | undefined;
}

/** Persistence and index backend port for catalog & search operations. */
export interface CatalogSearchBackendPort {
  upsertItem(item: NormalizedCatalogItem): Promise<void>;
  getItem(tenantId: string, itemId: string): Promise<NormalizedCatalogItem | null>;
  deleteItem(tenantId: string, itemId: string): Promise<boolean>;
  listTenantItems(tenantId: string): Promise<readonly NormalizedCatalogItem[]>;
}
