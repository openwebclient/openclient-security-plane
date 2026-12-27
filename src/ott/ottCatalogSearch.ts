import {
  DEFAULT_OTT_LIVE_CHANNELS,
  type OttCatalogItem,
  type OttLiveChannel,
} from './ottCatalogFixtures.ts';

/** Browse/filter query parameters passed from `GET /content/v2/discover/browse`. */
export interface OttBrowseQuery {
  readonly genre?: string;
  readonly sortBy?: string;
  readonly start?: number;
  readonly limit?: number;
}

/** Filters, sorts, and paginates OTT catalog items for browse views. */
export function filterAndPaginateCatalog(
  items: readonly OttCatalogItem[],
  query: OttBrowseQuery,
): { items: OttCatalogItem[]; total: number } {
  const genreFilter = query.genre?.trim().toLowerCase();
  const filtered = genreFilter
    ? items.filter((item) => item.genres.some((g) => g.toLowerCase() === genreFilter))
    : [...items];

  if (query.sortBy === 'title') {
    filtered.sort((a, b) => a.title.localeCompare(b.title));
  }

  const start = Math.max(0, query.start ?? 0);
  const limit = Math.max(1, Math.min(100, query.limit ?? 24));

  return { items: filtered.slice(start, start + limit), total: filtered.length };
}

/** Case-insensitive search across catalog titles, descriptions, and genres. */
export function searchCatalogItems(items: readonly OttCatalogItem[], rawQuery: string): OttCatalogItem[] {
  const needle = rawQuery.trim().toLowerCase();
  if (!needle) return [...items];

  return items.filter(
    (item) =>
      item.title.toLowerCase().includes(needle)
      || item.description.toLowerCase().includes(needle)
      || item.genres.some((g) => g.toLowerCase().includes(needle)),
  );
}

/** Finds catalog titles sharing genres with a target item ID. */
export function findSimilarCatalogItems(items: readonly OttCatalogItem[], itemId: string): OttCatalogItem[] {
  const target = items.find((i) => i.id === itemId);
  if (!target) return items.slice(0, 4);

  const genres = new Set(target.genres);

  return items.filter((i) => i.id !== itemId && i.genres.some((g) => genres.has(g)));
}

/** Synthesizes season metadata for a series ID. */
export function buildSeasonsForSeries(seriesId: string): Array<Record<string, unknown>> {
  return [{ id: `season-${seriesId}-1`, seriesId, number: 1, title: 'Season 1' }];
}

/** Builds live linear EPG schedule entries for active channels. */
export function listLiveSchedule(channels: readonly OttLiveChannel[] = DEFAULT_OTT_LIVE_CHANNELS): Array<Record<string, unknown>> {
  const nowIso = new Date().toISOString();

  return channels.map((ch) => ({
    channelId: ch.id,
    title: `${ch.title} — Featured Block`,
    startIso: nowIso,
  }));
}
