import crypto from 'node:crypto';
import type { DynamoDocumentStore, DynamoRecord } from '#src/storage/dynamoClient';
import {
  buildSeasonsForSeries,
  filterAndPaginateCatalog,
  findSimilarCatalogItems,
  listLiveSchedule,
  searchCatalogItems,
  type OttBrowseQuery,
} from './ottCatalogSearch.ts';

export {
  buildSeasonsForSeries,
  filterAndPaginateCatalog,
  findSimilarCatalogItems,
  listLiveSchedule,
  searchCatalogItems,
  type OttBrowseQuery,
};

/** User custom list persisted under DynamoDB `OTT_USER#<accountId>` / `LIST#<profileId>#<id>`. */
export interface OttCustomList {
  readonly id: string;
  readonly title: string;
  readonly itemIds: readonly string[];
}

function extractCustomList(record: DynamoRecord): OttCustomList | null {
  const raw = record['list'];
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;

  const rec: Record<string, unknown> = { ...raw };
  const id = rec['id'];
  const title = rec['title'];
  const itemIds = rec['itemIds'];
  if (typeof id !== 'string' || typeof title !== 'string' || !Array.isArray(itemIds)) return null;

  return { id, title, itemIds: itemIds.filter((x): x is string => typeof x === 'string') };
}

/** Deletes all watch-history playhead rows for one account profile. */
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

/** Clamps and persists a 1–5 user rating for a catalog item. */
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

/** Lists custom watchlists created by a household profile. */
export async function listProfileCustomLists(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
): Promise<OttCustomList[]> {
  const rows = await store.queryByPk(`OTT_USER#${accountId}`, `LIST#${profileId}#`);

  return rows.map(extractCustomList).filter((item): item is OttCustomList => item !== null);
}

/** Persists a new custom watchlist for a household profile. */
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

/** Deletes a household profile record from an account partition. */
export async function deleteAccountProfile(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
): Promise<void> {
  await store.deleteItem(`OTT_USER#${accountId}`, `PROFILE#${profileId}`);
}
