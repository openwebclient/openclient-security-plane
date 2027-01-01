import {
  CATALOG_SEARCH_SORT_FIELDS,
  CATALOG_SORT_ORDERS,
} from './catalogSearchConstants.ts';
import { resolveLocalizedFields } from './catalogSearchLocale.ts';
import type { CatalogSearchHit, NormalizedCatalogItem } from './catalogSearchTypes.ts';

/** Computes deterministic text + popularity relevance score for a candidate hit. */
export function computeRelevanceScore(
  hit: Omit<CatalogSearchHit, 'relevanceScore'>,
  queryText: string,
): number {
  if (queryText.length === 0) {
    return Number((hit.popularityScore / 100).toFixed(4));
  }

  const tokens = queryText.toLowerCase().split(/\s+/).filter((t) => t.length > 0);
  const titleLower = hit.title.toLowerCase();
  const synopsisLower = hit.synopsis.toLowerCase();
  const tagSet = new Set([...hit.genres, ...hit.tags].map((v) => v.toLowerCase()));

  let score = 0;
  for (const token of tokens) {
    if (titleLower === token) score += 100;
    else if (titleLower.includes(token)) score += 40;

    if (tagSet.has(token)) score += 25;
    if (synopsisLower.includes(token)) score += 10;
  }

  return score > 0 ? Number((score + hit.popularityScore / 10_000).toFixed(4)) : 0;
}

/** Deterministic comparator with `itemId` tie-breaker for stable cursor pagination. */
export function compareHits(
  a: CatalogSearchHit,
  b: CatalogSearchHit,
  sortBy: string,
  sortOrder: string,
): number {
  const dir = sortOrder === CATALOG_SORT_ORDERS.ASC ? 1 : -1;
  let primary = 0;

  if (sortBy === CATALOG_SEARCH_SORT_FIELDS.RELEVANCE) primary = a.relevanceScore - b.relevanceScore;
  else if (sortBy === CATALOG_SEARCH_SORT_FIELDS.RELEASE_YEAR) primary = a.releaseYear - b.releaseYear;
  else if (sortBy === CATALOG_SEARCH_SORT_FIELDS.UPDATED_AT) primary = a.updatedAtEpochSec - b.updatedAtEpochSec;
  else primary = a.popularityScore - b.popularityScore;

  if (primary !== 0) return primary * dir;
  return a.itemId.localeCompare(b.itemId);
}

/** Projects a normalized catalog item into a locale-resolved `CatalogSearchHit`. */
export function toSearchHit(
  item: NormalizedCatalogItem,
  requestedLocale: string,
  queryText: string,
): CatalogSearchHit {
  const { resolvedLocale, fields } = resolveLocalizedFields(
    item.localized,
    requestedLocale,
    item.defaultLocale,
  );

  const baseHit = {
    itemId: item.itemId,
    tenantId: item.tenantId,
    mediaType: item.mediaType,
    requestedLocale,
    resolvedLocale,
    title: fields.title,
    synopsis: fields.synopsis,
    genres: fields.genres,
    tags: fields.tags,
    releaseYear: item.releaseYear,
    maturityRating: item.maturityRating,
    durationSeconds: item.durationSeconds,
    popularityScore: item.popularityScore,
    availabilityStatus: item.availabilityStatus,
    updatedAtEpochSec: item.updatedAtEpochSec,
  };

  return { ...baseHit, relevanceScore: computeRelevanceScore(baseHit, queryText) };
}
