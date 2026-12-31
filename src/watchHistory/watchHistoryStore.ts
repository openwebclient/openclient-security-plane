import { DynamoConditionalCheckError, type DynamoDocumentStore } from '#src/storage/dynamoClient';
import { isWatchHistoryRecord } from './watchHistoryGuards.ts';
import {
  parseWatchHistoryRecord,
  toEventReceiptPk,
  toEventReceiptSk,
  toHistoryPk,
  toHistorySk,
} from './watchHistoryParsers.ts';
import type { WatchHistoryRecord } from './watchHistoryTypes.ts';

/** Loads one watch-history record by account, profile, and mediaId. */
export async function loadWatchHistoryItem(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
  mediaId: string,
): Promise<WatchHistoryRecord | null> {
  return parseWatchHistoryRecord(await store.getItem(toHistoryPk(accountId, profileId), toHistorySk(mediaId)));
}

/** Lists all non-expired watch-history records for a profile, ordered deterministically. */
export async function listProfileWatchHistory(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
): Promise<ReadonlyArray<WatchHistoryRecord>> {
  const rows = await store.queryByPk(toHistoryPk(accountId, profileId), 'ITEM#');
  const parsed = rows
    .map((row) => parseWatchHistoryRecord(row))
    .filter((item): item is WatchHistoryRecord => item !== null);

  return parsed.sort((a, b) =>
    b.updatedAtEpochSec !== a.updatedAtEpochSec
      ? b.updatedAtEpochSec - a.updatedAtEpochSec
      : a.mediaId.localeCompare(b.mediaId),
  );
}

/**
 * Claims an idempotency receipt for `clientEventId`. Returns the previously stored
 * WatchHistoryRecord snapshot if this event was already processed, or `null` when claimed.
 */
export async function claimOrLoadEventReceipt(
  store: DynamoDocumentStore,
  record: WatchHistoryRecord,
): Promise<WatchHistoryRecord | null> {
  const pk = toEventReceiptPk(record.accountId, record.profileId);
  const sk = toEventReceiptSk(record.clientEventId);

  try {
    await store.putItem(
      {
        pk,
        sk,
        ttl: record.ttl,
        snapshot: record,
      },
      { ifNotExists: true },
    );
    return null;
  } catch (error) {
    if (!(error instanceof DynamoConditionalCheckError)) throw error;
    const existing = await store.getItem(pk, sk, true);
    const snapshot = existing?.['snapshot'];
    return isWatchHistoryRecord(snapshot) ? snapshot : record;
  }
}

/** Persists a watch-history record in DynamoDB. */
export async function saveWatchHistoryItem(
  store: DynamoDocumentStore,
  record: WatchHistoryRecord,
): Promise<void> {
  await store.putItem({
    pk: toHistoryPk(record.accountId, record.profileId),
    sk: toHistorySk(record.mediaId),
    ...record,
  });
}

/** Deletes a single watch-history item; returns 1 if removed or 0 if absent. */
export async function deleteSingleWatchHistoryItem(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
  mediaId: string,
): Promise<number> {
  const existing = await store.getItem(toHistoryPk(accountId, profileId), toHistorySk(mediaId));
  if (!existing) return 0;

  await store.deleteItem(toHistoryPk(accountId, profileId), toHistorySk(mediaId));
  return 1;
}

/** Deletes all watch-history items and idempotency receipts for a profile. */
export async function deleteAllProfileWatchHistory(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
): Promise<number> {
  const historyPk = toHistoryPk(accountId, profileId);
  const eventPk = toEventReceiptPk(accountId, profileId);

  const [historyRows, eventRows] = await Promise.all([
    store.queryByPk(historyPk, 'ITEM#'),
    store.queryByPk(eventPk, 'EVT#'),
  ]);

  await Promise.all([
    ...historyRows.map((row) => store.deleteItem(historyPk, row.sk)),
    ...eventRows.map((row) => store.deleteItem(eventPk, row.sk)),
  ]);

  return historyRows.length;
}
