import crypto from 'node:crypto';
import type { DynamoDocumentStore, DynamoRecord } from '../storage/dynamoClient.ts';
import {
  DEFAULT_OTT_LIVE_CHANNELS,
  type OttCatalogItem,
  type OttLiveChannel,
} from './ottCatalogFixtures.ts';

/** User custom list persisted under DynamoDB `OTT_USER#<accountId>` / `LIST#<profileId>#<id>`. */
export interface OttCustomList {
  readonly id: string;
  readonly title: string;
  readonly itemIds: readonly string[];
}

/** Browse/filter query parameters passed from `GET /content/v2/discover/browse`. */
export interface OttBrowseQuery {
  readonly genre?: string;
  readonly sortBy?: string;
  readonly start?: number;
  readonly limit?: number;
}

interface CustomListRecord extends DynamoRecord {
  list: OttCustomList;
}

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

export function findSimilarCatalogItems(items: readonly OttCatalogItem[], itemId: string): OttCatalogItem[] {
  const target = items.find((i) => i.id === itemId);
  if (!target) return items.slice(0, 4);

  const genres = new Set(target.genres);

  return items.filter((i) => i.id !== itemId && i.genres.some((g) => genres.has(g)));
}

export function buildSeasonsForSeries(seriesId: string): Array<Record<string, unknown>> {
  return [{ id: `season-${seriesId}-1`, seriesId, number: 1, title: 'Season 1' }];
}

export function listLiveSchedule(channels: readonly OttLiveChannel[] = DEFAULT_OTT_LIVE_CHANNELS): Array<Record<string, unknown>> {
  const nowIso = new Date().toISOString();

  return channels.map((ch) => ({
    channelId: ch.id,
    title: `${ch.title} — Featured Block`,
    startIso: nowIso,
  }));
}

export async function clearProfileWatchHistory(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
): Promise<number> {
  const rows = await store.queryByPk(`OTT_USER#${accountId}`, `PLAYHEAD#${profileId}#`);
  for (const row of rows) {
    await store.deleteItem(row.pk, row.sk);
  }

  return rows.length;
}

export async function setItemRating(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
  itemId: string,
  rating: number,
): Promise<{ itemId: string; rating: number }> {
  const clamped = Math.max(1, Math.min(5, Math.round(rating)));
  await store.putItem({
    pk: `OTT_USER#${accountId}`,
    sk: `RATING#${profileId}#${itemId}`,
    itemId,
    rating: clamped,
  });

  return { itemId, rating: clamped };
}

export async function listProfileCustomLists(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
): Promise<OttCustomList[]> {
  const rows = await store.queryByPk<CustomListRecord>(`OTT_USER#${accountId}`, `LIST#${profileId}#`);

  return rows.map((r) => r.list);
}

export async function createProfileCustomList(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
  title: string,
  itemIds: readonly string[],
): Promise<OttCustomList> {
  const id = `list-${crypto.randomBytes(4).toString('hex')}`;
  const list: OttCustomList = { id, title: title.trim() || 'My List', itemIds: [...itemIds] };

  await store.putItem({ pk: `OTT_USER#${accountId}`, sk: `LIST#${profileId}#${id}`, list });

  return list;
}

export async function deleteAccountProfile(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
): Promise<void> {
  await store.deleteItem(`OTT_USER#${accountId}`, `PROFILE#${profileId}`);
}
