import { MS_PER_SECOND } from '#src/constants/time';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import { WatchHistoryError } from './WatchHistoryError.ts';
import { buildWatchHistoryRecord } from './watchHistoryParsers.ts';
import { claimOrLoadEventReceipt, loadWatchHistoryItem, saveWatchHistoryItem } from './watchHistoryStore.ts';
import {
  WATCH_HISTORY_AUDIT_EVENTS,
  WATCH_HISTORY_ERROR_CODES,
  WATCH_HISTORY_LIMITS,
  WATCH_HISTORY_SCHEMA_VERSION,
  type BatchSyncItemResult,
  type BatchSyncResult,
  type BatchWatchProgressItem,
  type RecordWatchProgressInput,
  type RecordWatchProgressResult,
  type WatchHistoryPolicyConfig,
} from './watchHistoryTypes.ts';
import { validateWatchProgressInput } from './watchHistoryValidation.ts';

/** Executes an idempotent single watch-progress write with audit emission. */
export async function executeRecordWatchProgress(
  store: DynamoDocumentStore,
  input: RecordWatchProgressInput,
  policy: WatchHistoryPolicyConfig,
  nowEpochSec: number,
  emitAudit: (record: SecurityAuditRecord) => void,
): Promise<RecordWatchProgressResult> {
  const clean = validateWatchProgressInput(input);
  const existing = await loadWatchHistoryItem(store, clean.accountId, clean.profileId, clean.mediaId);
  const candidate = buildWatchHistoryRecord(clean, existing, policy, nowEpochSec);

  const replaySnapshot = await claimOrLoadEventReceipt(store, candidate);
  if (replaySnapshot) {
    return { record: replaySnapshot, idempotentReplay: true };
  }

  await saveWatchHistoryItem(store, candidate);
  emitAudit({
    timestamp: new Date(nowEpochSec * MS_PER_SECOND).toISOString(),
    correlationId: `wh-${clean.clientEventId}`,
    eventType: WATCH_HISTORY_AUDIT_EVENTS.PROGRESS_RECORDED,
    severity: 'INFO',
    details: {
      accountId: clean.accountId,
      profileId: clean.profileId,
      mediaId: clean.mediaId,
      status: candidate.status,
    },
  });

  return { record: candidate, idempotentReplay: false };
}

/** Synchronizes a bounded batch of watch-progress items deterministically. */
export async function executeBatchSync(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
  items: ReadonlyArray<BatchWatchProgressItem>,
  policy: WatchHistoryPolicyConfig,
  nowEpochSec: () => number,
  emitAudit: (record: SecurityAuditRecord) => void,
): Promise<BatchSyncResult> {
  if (items.length > WATCH_HISTORY_LIMITS.maxBatchSize) {
    throw new WatchHistoryError(
      WATCH_HISTORY_ERROR_CODES.BATCH_LIMIT_EXCEEDED,
      `Batch size ${items.length} exceeds limit ${WATCH_HISTORY_LIMITS.maxBatchSize}.`,
    );
  }

  const results: BatchSyncItemResult[] = [];
  let applied = 0;
  let replayed = 0;
  let rejected = 0;

  for (const item of items) {
    try {
      const res = await executeRecordWatchProgress(
        store,
        { ...item, accountId, profileId },
        policy,
        nowEpochSec(),
        emitAudit,
      );
      if (res.idempotentReplay) replayed += 1;
      else applied += 1;
      results.push({
        mediaId: res.record.mediaId,
        clientEventId: res.record.clientEventId,
        status: res.idempotentReplay ? 'replayed' : 'applied',
        record: res.record,
      });
    } catch (error) {
      rejected += 1;
      const code =
        error instanceof WatchHistoryError ? error.watchHistoryCode : WATCH_HISTORY_ERROR_CODES.INVALID_INPUT;
      results.push({
        mediaId: item.mediaId,
        clientEventId: item.clientEventId,
        status: 'rejected',
        errorCode: code,
        message: error instanceof Error ? error.message : 'Invalid batch item.',
      });
    }
  }

  emitAudit({
    timestamp: new Date(nowEpochSec() * MS_PER_SECOND).toISOString(),
    correlationId: `wh-batch-${profileId}`,
    eventType: WATCH_HISTORY_AUDIT_EVENTS.BATCH_SYNCED,
    severity: rejected > 0 ? 'WARN' : 'INFO',
    details: { accountId, profileId, total: items.length, applied, replayed, rejected },
  });

  return { schemaVersion: WATCH_HISTORY_SCHEMA_VERSION, total: items.length, applied, replayed, rejected, results };
}
