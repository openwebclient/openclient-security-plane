import { MS_PER_SECOND } from '#src/constants/time';
import type { SecurityAuditRecord } from '#src/types/event';
import { CatalogSearchError } from './CatalogSearchError.ts';
import { normalizeLocaleTag } from './catalogSearchLocale.ts';
import {
  buildQueryFingerprint,
  computeCatalogETag,
  decodeSearchCursor,
  encodeSearchCursor,
  matchesIfNoneMatch,
} from './catalogSearchPagination.ts';
import { compareHits, toSearchHit } from './catalogSearchScoring.ts';
import {
  CATALOG_ERROR_CODES,
  CATALOG_SCHEMA_VERSION,
  CATALOG_SEARCH_AUDIT_EVENTS,
  CATALOG_SEARCH_LIMITS,
  type CatalogItemInput,
  type CatalogItemResponse,
  type CatalogSearchBackendPort,
  type CatalogSearchQuery,
  type CatalogSearchResponse,
  type NormalizedCatalogItem,
} from './catalogSearchTypes.ts';
import { assertValidIdentifier, normalizeCatalogItemInput, validateSearchQuery } from './catalogSearchValidation.ts';

/**
 * Catalog and search facade with normalized content model, cursor pagination,
 * ETag 304 caching, and locale-aware field resolution.
 */
export class CatalogSearchService {
  private readonly backend: CatalogSearchBackendPort;
  private readonly nowEpochSec: () => number;
  private readonly emitAudit: (record: SecurityAuditRecord) => void;
  private readonly cacheControl = `private, max-age=${CATALOG_SEARCH_LIMITS.defaultCacheMaxAgeSec}`;

  constructor(
    backend: CatalogSearchBackendPort,
    nowEpochSec: () => number,
    emitAudit: (record: SecurityAuditRecord) => void,
  ) {
    this.backend = backend;
    this.nowEpochSec = nowEpochSec;
    this.emitAudit = emitAudit;
  }

  /** Normalizes and persists a catalog item, preserving all localized entries. */
  async upsertItem(input: CatalogItemInput): Promise<NormalizedCatalogItem> {
    const cleanTenant = assertValidIdentifier(input.tenantId, 'tenantId');
    const cleanItem = assertValidIdentifier(input.itemId, 'itemId');
    const existing = await this.backend.getItem(cleanTenant, cleanItem);

    const normalized = normalizeCatalogItemInput(input, this.nowEpochSec(), existing?.createdAtEpochSec);
    await this.backend.upsertItem(normalized);

    this.emitAudit({
      timestamp: new Date(this.nowEpochSec() * MS_PER_SECOND).toISOString(),
      correlationId: `cat-upsert-${normalized.itemId}`,
      eventType: CATALOG_SEARCH_AUDIT_EVENTS.ITEM_UPSERTED,
      severity: 'INFO',
      details: { tenantId: normalized.tenantId, itemId: normalized.itemId, mediaType: normalized.mediaType },
    });

    return normalized;
  }

  /** Fetches one catalog item with locale resolution and conditional ETag (`If-None-Match`) support. */
  async getItem(
    tenantId: string,
    itemId: string,
    options?: { readonly locale?: string | undefined; readonly ifNoneMatch?: string | undefined },
  ): Promise<CatalogItemResponse> {
    const cleanTenant = assertValidIdentifier(tenantId, 'tenantId');
    const cleanItem = assertValidIdentifier(itemId, 'itemId');
    const locale = normalizeLocaleTag(options?.locale ?? CATALOG_SEARCH_LIMITS.defaultLocale);

    const found = await this.backend.getItem(cleanTenant, cleanItem);
    if (!found) {
      throw new CatalogSearchError(CATALOG_ERROR_CODES.NOT_FOUND, `Catalog item "${cleanItem}" not found.`);
    }

    const resolvedView = toSearchHit(found, locale, '');
    const etag = computeCatalogETag({ item: found, resolvedView });
    if (matchesIfNoneMatch(options?.ifNoneMatch, etag)) {
      return { schemaVersion: CATALOG_SCHEMA_VERSION, notModified: true, etag, cacheControl: this.cacheControl };
    }

    return {
      schemaVersion: CATALOG_SCHEMA_VERSION, notModified: false, etag,
      cacheControl: this.cacheControl, item: found, resolvedView,
    };
  }

  /** Deletes a catalog item by tenant and item ID. */
  async deleteItem(tenantId: string, itemId: string): Promise<{ readonly deleted: boolean }> {
    const cleanTenant = assertValidIdentifier(tenantId, 'tenantId');
    const cleanItem = assertValidIdentifier(itemId, 'itemId');
    const deleted = await this.backend.deleteItem(cleanTenant, cleanItem);

    if (deleted) {
      this.emitAudit({
        timestamp: new Date(this.nowEpochSec() * MS_PER_SECOND).toISOString(),
        correlationId: `cat-del-${cleanItem}`,
        eventType: CATALOG_SEARCH_AUDIT_EVENTS.ITEM_DELETED,
        severity: 'INFO',
        details: { tenantId: cleanTenant, itemId: cleanItem },
      });
    }

    return { deleted };
  }

  /** Executes a deterministic, cursor-paginated, locale-aware catalog search with ETag caching. */
  async search(rawQuery: CatalogSearchQuery): Promise<CatalogSearchResponse> {
    const q = validateSearchQuery(rawQuery);
    const fingerprint = buildQueryFingerprint({
      tenantId: q.tenantId, queryText: q.queryText, locale: q.locale, mediaType: q.mediaType,
      availabilityStatus: q.availabilityStatus, genre: q.genre, minReleaseYear: q.minReleaseYear,
      maxReleaseYear: q.maxReleaseYear, sortBy: q.sortBy, sortOrder: q.sortOrder, limit: q.limit,
    });

    const offset = q.cursor ? decodeSearchCursor(q.cursor, fingerprint) : 0;
    const allItems = await this.backend.listTenantItems(q.tenantId);

    const hits = allItems
      .filter((item) => (!q.mediaType || item.mediaType === q.mediaType) && (!q.availabilityStatus || item.availabilityStatus === q.availabilityStatus))
      .filter((item) => (q.minReleaseYear === undefined || item.releaseYear >= q.minReleaseYear) && (q.maxReleaseYear === undefined || item.releaseYear <= q.maxReleaseYear))
      .map((item) => toSearchHit(item, q.locale, q.queryText))
      .filter((hit) => (!q.genre || hit.genres.some((g) => g.toLowerCase() === q.genre)) && (q.queryText.length === 0 || hit.relevanceScore > 0))
      .sort((a, b) => compareHits(a, b, q.sortBy, q.sortOrder));

    const page = hits.slice(offset, offset + q.limit);
    const nextOffset = offset + page.length;
    const nextCursor = nextOffset < hits.length ? encodeSearchCursor(fingerprint, nextOffset) : undefined;
    const etag = computeCatalogETag({ fingerprint, offset, totalMatches: hits.length, items: page, nextCursor });

    if (matchesIfNoneMatch(q.ifNoneMatch, etag)) {
      return {
        schemaVersion: CATALOG_SCHEMA_VERSION, notModified: true, etag,
        cacheControl: this.cacheControl, requestedLocale: q.locale, totalMatches: hits.length, items: [],
      };
    }

    return {
      schemaVersion: CATALOG_SCHEMA_VERSION, notModified: false, etag, cacheControl: this.cacheControl,
      requestedLocale: q.locale, totalMatches: hits.length, items: page,
      ...(nextCursor !== undefined ? { nextCursor } : {}),
    };
  }
}
