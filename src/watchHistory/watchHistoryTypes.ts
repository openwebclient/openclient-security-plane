/**
 * Domain types, frozen enums, limits, and safe defaults for watch-history & continue-watching.
 */
export const WATCH_HISTORY_SCHEMA_VERSION = '1.0.0' as const;

/** Canonical lifecycle statuses for persisted watch-history records. */
export const WATCH_HISTORY_STATUS = Object.freeze({
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
} as const);

export type WatchHistoryStatus = (typeof WATCH_HISTORY_STATUS)[keyof typeof WATCH_HISTORY_STATUS];

/** Machine-readable error codes emitted by the watch-history service. */
export const WATCH_HISTORY_ERROR_CODES = Object.freeze({
  INVALID_INPUT: 'INVALID_WATCH_HISTORY_INPUT',
  NOT_FOUND: 'WATCH_HISTORY_NOT_FOUND',
  BATCH_LIMIT_EXCEEDED: 'WATCH_HISTORY_BATCH_LIMIT_EXCEEDED',
  DUPLICATE_CONFLICT: 'WATCH_HISTORY_DUPLICATE_CONFLICT',
} as const);

export type WatchHistoryErrorCode = (typeof WATCH_HISTORY_ERROR_CODES)[keyof typeof WATCH_HISTORY_ERROR_CODES];

/** Audit event types emitted for watch-history mutations and privacy deletions. */
export const WATCH_HISTORY_AUDIT_EVENTS = Object.freeze({
  PROGRESS_RECORDED: 'WATCH_HISTORY_PROGRESS_RECORDED',
  BATCH_SYNCED: 'WATCH_HISTORY_BATCH_SYNCED',
  HISTORY_DELETED: 'WATCH_HISTORY_DELETED',
  EXPIRED_PURGED: 'WATCH_HISTORY_EXPIRED_PURGED',
} as const);

/** Hard bounds enforced on playback positions, durations, batch sizes, and TTLs. */
export const WATCH_HISTORY_LIMITS = Object.freeze({
  minPositionSeconds: 0,
  maxPositionSeconds: 86_400,
  minDurationSeconds: 1,
  maxDurationSeconds: 86_400,
  minResumeThresholdSeconds: 0,
  defaultResumeThresholdSeconds: 10,
  defaultCompletionRatio: 0.9,
  maxBatchSize: 50,
  minTtlSeconds: 60,
  defaultTtlSeconds: 90 * 86_400,
  maxContinueWatchingLimit: 100,
  defaultContinueWatchingLimit: 20,
} as const);

/** Server-side policy governing resume eligibility, completion, and retention TTL. */
export interface WatchHistoryPolicyConfig {
  readonly resumeThresholdSeconds: number;
  readonly completionRatio: number;
  readonly defaultTtlSeconds: number;
}

/** Default server-side resume threshold, completion ratio, and retention TTL policy. */
export const DEFAULT_WATCH_HISTORY_POLICY: WatchHistoryPolicyConfig = Object.freeze({
  resumeThresholdSeconds: WATCH_HISTORY_LIMITS.defaultResumeThresholdSeconds,
  completionRatio: WATCH_HISTORY_LIMITS.defaultCompletionRatio,
  defaultTtlSeconds: WATCH_HISTORY_LIMITS.defaultTtlSeconds,
});

/** Input payload for recording a single idempotent playback progress event. */
export interface RecordWatchProgressInput {
  readonly accountId: string;
  readonly profileId: string;
  readonly mediaId: string;
  readonly clientEventId: string;
  readonly positionSeconds: number;
  readonly durationSeconds: number;
  readonly seriesId?: string | undefined;
  readonly seasonNumber?: number | undefined;
  readonly episodeNumber?: number | undefined;
  readonly updatedAtEpochSec?: number | undefined;
  readonly ttlSeconds?: number | undefined;
}

/** Item payload inside a batch-sync request (profile/account supplied at batch level). */
export interface BatchWatchProgressItem {
  readonly mediaId: string;
  readonly clientEventId: string;
  readonly positionSeconds: number;
  readonly durationSeconds: number;
  readonly seriesId?: string | undefined;
  readonly seasonNumber?: number | undefined;
  readonly episodeNumber?: number | undefined;
  readonly updatedAtEpochSec?: number | undefined;
  readonly ttlSeconds?: number | undefined;
}

/** Persisted watch-history item for one profile and media asset. */
export interface WatchHistoryRecord {
  readonly schemaVersion: string;
  readonly accountId: string;
  readonly profileId: string;
  readonly mediaId: string;
  readonly clientEventId: string;
  readonly positionSeconds: number;
  readonly durationSeconds: number;
  readonly progressRatio: number;
  readonly status: WatchHistoryStatus;
  readonly resumeEligible: boolean;
  readonly completed: boolean;
  readonly seriesId?: string | undefined;
  readonly seasonNumber?: number | undefined;
  readonly episodeNumber?: number | undefined;
  readonly createdAtEpochSec: number;
  readonly updatedAtEpochSec: number;
  readonly ttl: number;
}

/** Result returned from recording a single progress write. */
export interface RecordWatchProgressResult {
  readonly record: WatchHistoryRecord;
  readonly idempotentReplay: boolean;
}

/** Per-item outcome inside a batch-sync response. */
export interface BatchSyncItemResult {
  readonly mediaId: string;
  readonly clientEventId: string;
  readonly status: 'applied' | 'replayed' | 'rejected';
  readonly record?: WatchHistoryRecord | undefined;
  readonly errorCode?: WatchHistoryErrorCode | undefined;
  readonly message?: string | undefined;
}

/** Deterministic summary returned by batch progress synchronization. */
export interface BatchSyncResult {
  readonly schemaVersion: string;
  readonly total: number;
  readonly applied: number;
  readonly replayed: number;
  readonly rejected: number;
  readonly results: ReadonlyArray<BatchSyncItemResult>;
}

/** Query options for continue-watching rails. */
export interface ContinueWatchingQueryOptions {
  readonly limit?: number | undefined;
  readonly includeCompleted?: boolean | undefined;
}

/** Result returned by privacy-deletion operations. */
export interface PrivacyDeleteResult {
  readonly deletedCount: number;
  readonly accountId: string;
  readonly profileId: string;
  readonly mediaId?: string | undefined;
}
