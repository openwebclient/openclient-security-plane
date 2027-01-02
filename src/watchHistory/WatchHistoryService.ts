import { MS_PER_SECOND } from '#src/constants/time';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import { WatchHistoryError } from './WatchHistoryError.ts';
import { executeBatchSync, executeRecordWatchProgress } from './watchHistoryMutations.ts';
import { WATCH_HISTORY_EVT_PK_PREFIX, WATCH_HISTORY_PK_PREFIX } from './watchHistoryParsers.ts';
import {
  deleteAllProfileWatchHistory,
  deleteSingleWatchHistoryItem,
  listProfileWatchHistory,
  loadWatchHistoryItem,
} from './watchHistoryStore.ts';
import {
  WATCH_HISTORY_AUDIT_EVENTS,
  WATCH_HISTORY_ERROR_CODES,
  WATCH_HISTORY_LIMITS,
  type BatchSyncResult,
  type BatchWatchProgressItem,
  type ContinueWatchingQueryOptions,
  type PrivacyDeleteResult,
  type RecordWatchProgressInput,
  type RecordWatchProgressResult,
  type WatchHistoryPolicyConfig,
  type WatchHistoryRecord,
} from './watchHistoryTypes.ts';
import { assertValidIdentifier, resolveWatchHistoryPolicy } from './watchHistoryValidation.ts';

/**
 * Idempotent watch-history and continue-watching service with server-side resume
 * thresholds, batch sync, TTL retention, and privacy deletion.
 */
export class WatchHistoryService {
  private readonly store: DynamoDocumentStore;
  private readonly nowEpochSec: () => number;
  private readonly emitAudit: (record: SecurityAuditRecord) => void;
  private readonly policy: WatchHistoryPolicyConfig;

  constructor(
    store: DynamoDocumentStore,
    nowEpochSec: () => number,
    emitAudit: (record: SecurityAuditRecord) => void,
    policyOverrides?: Partial<WatchHistoryPolicyConfig>,
  ) {
    this.store = store;
    this.nowEpochSec = nowEpochSec;
    this.emitAudit = emitAudit;
    this.policy = resolveWatchHistoryPolicy(policyOverrides);
  }

  /** Records playback progress idempotently using `clientEventId`. */
  recordProgress(input: RecordWatchProgressInput): Promise<RecordWatchProgressResult> {
    return executeRecordWatchProgress(this.store, input, this.policy, this.nowEpochSec(), this.emitAudit);
  }

  /** Retrieves one watch-history item or throws `WATCH_HISTORY_NOT_FOUND` (404). */
  async getWatchHistoryItem(accountId: string, profileId: string, mediaId: string): Promise<WatchHistoryRecord> {
    const cleanAccount = assertValidIdentifier(accountId, 'accountId');
    const cleanProfile = assertValidIdentifier(profileId, 'profileId');
    const cleanMedia = assertValidIdentifier(mediaId, 'mediaId');
    const found = await loadWatchHistoryItem(this.store, cleanAccount, cleanProfile, cleanMedia);
    if (!found) {
      throw new WatchHistoryError(WATCH_HISTORY_ERROR_CODES.NOT_FOUND, `Watch history not found for ${cleanMedia}.`);
    }
    return found;
  }

  /** Lists continue-watching items ordered by most recently updated, filtering by resume threshold. */
  async listContinueWatching(
    accountId: string,
    profileId: string,
    options?: ContinueWatchingQueryOptions,
  ): Promise<ReadonlyArray<WatchHistoryRecord>> {
    const cleanAccount = assertValidIdentifier(accountId, 'accountId');
    const cleanProfile = assertValidIdentifier(profileId, 'profileId');
    const limit = Math.min(
      WATCH_HISTORY_LIMITS.maxContinueWatchingLimit,
      Math.max(1, options?.limit ?? WATCH_HISTORY_LIMITS.defaultContinueWatchingLimit),
    );
    const items = await listProfileWatchHistory(this.store, cleanAccount, cleanProfile);
    const filtered = options?.includeCompleted ? items : items.filter((item) => item.resumeEligible);
    return filtered.slice(0, limit);
  }

  /** Synchronizes a bounded batch of progress events deterministically. */
  batchSync(
    accountId: string,
    profileId: string,
    items: ReadonlyArray<BatchWatchProgressItem>,
  ): Promise<BatchSyncResult> {
    const cleanAccount = assertValidIdentifier(accountId, 'accountId');
    const cleanProfile = assertValidIdentifier(profileId, 'profileId');
    return executeBatchSync(
      this.store,
      cleanAccount,
      cleanProfile,
      items,
      this.policy,
      this.nowEpochSec,
      this.emitAudit,
    );
  }

  /** Deletes one media item from a profile's watch history (privacy deletion). */
  async deleteItem(accountId: string, profileId: string, mediaId: string): Promise<PrivacyDeleteResult> {
    const cleanAccount = assertValidIdentifier(accountId, 'accountId');
    const cleanProfile = assertValidIdentifier(profileId, 'profileId');
    const cleanMedia = assertValidIdentifier(mediaId, 'mediaId');
    const deletedCount = await deleteSingleWatchHistoryItem(this.store, cleanAccount, cleanProfile, cleanMedia);

    this.emitAudit({
      timestamp: new Date(this.nowEpochSec() * MS_PER_SECOND).toISOString(),
      correlationId: `wh-del-${cleanMedia}`,
      eventType: WATCH_HISTORY_AUDIT_EVENTS.HISTORY_DELETED,
      severity: 'INFO',
      details: { accountId: cleanAccount, profileId: cleanProfile, mediaId: cleanMedia, deletedCount },
    });
    return { deletedCount, accountId: cleanAccount, profileId: cleanProfile, mediaId: cleanMedia };
  }

  /** Deletes all watch history and idempotency receipts for a profile (privacy deletion). */
  async deleteProfileHistory(accountId: string, profileId: string): Promise<PrivacyDeleteResult> {
    const cleanAccount = assertValidIdentifier(accountId, 'accountId');
    const cleanProfile = assertValidIdentifier(profileId, 'profileId');
    const deletedCount = await deleteAllProfileWatchHistory(this.store, cleanAccount, cleanProfile);
    this.emitAudit({
      timestamp: new Date(this.nowEpochSec() * MS_PER_SECOND).toISOString(),
      correlationId: `wh-del-${cleanProfile}`,
      eventType: WATCH_HISTORY_AUDIT_EVENTS.HISTORY_DELETED,
      severity: 'INFO',
      details: { accountId: cleanAccount, profileId: cleanProfile, deletedCount },
    });
    return { deletedCount, accountId: cleanAccount, profileId: cleanProfile };
  }

  /** Purges expired watch-history records and idempotency receipts up to `nowEpochSec`. */
  async purgeExpired(nowEpochSec = this.nowEpochSec()): Promise<{ purgedRecords: number; purgedReceipts: number }> {
    const [records, receipts] = await Promise.all([
      this.store.drainExpiredByPrefix(WATCH_HISTORY_PK_PREFIX, nowEpochSec),
      this.store.drainExpiredByPrefix(WATCH_HISTORY_EVT_PK_PREFIX, nowEpochSec),
    ]);
    return { purgedRecords: records.length, purgedReceipts: receipts.length };
  }
}
