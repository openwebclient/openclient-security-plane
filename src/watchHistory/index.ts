export { WatchHistoryError } from './WatchHistoryError.ts';
export { WatchHistoryService } from './WatchHistoryService.ts';
export { executeBatchSync, executeRecordWatchProgress } from './watchHistoryMutations.ts';
export {
  isRecordWatchProgressInput,
  isWatchHistoryErrorCode,
  isWatchHistoryRecord,
  isWatchHistoryStatus,
} from './watchHistoryGuards.ts';
export {
  buildWatchHistoryRecord,
  parseWatchHistoryRecord,
  toEventReceiptPk,
  toEventReceiptSk,
  toHistoryPk,
  toHistorySk,
  WATCH_HISTORY_EVT_PK_PREFIX,
  WATCH_HISTORY_PK_PREFIX,
} from './watchHistoryParsers.ts';
export {
  claimOrLoadEventReceipt,
  deleteAllProfileWatchHistory,
  deleteSingleWatchHistoryItem,
  listProfileWatchHistory,
  loadWatchHistoryItem,
  saveWatchHistoryItem,
} from './watchHistoryStore.ts';
export {
  DEFAULT_WATCH_HISTORY_POLICY,
  WATCH_HISTORY_AUDIT_EVENTS,
  WATCH_HISTORY_ERROR_CODES,
  WATCH_HISTORY_LIMITS,
  WATCH_HISTORY_SCHEMA_VERSION,
  WATCH_HISTORY_STATUS,
  type BatchSyncItemResult,
  type BatchSyncResult,
  type BatchWatchProgressItem,
  type ContinueWatchingQueryOptions,
  type PrivacyDeleteResult,
  type RecordWatchProgressInput,
  type RecordWatchProgressResult,
  type WatchHistoryErrorCode,
  type WatchHistoryPolicyConfig,
  type WatchHistoryRecord,
  type WatchHistoryStatus,
} from './watchHistoryTypes.ts';
export {
  assertValidIdentifier,
  resolveWatchHistoryPolicy,
  validateWatchProgressInput,
} from './watchHistoryValidation.ts';
