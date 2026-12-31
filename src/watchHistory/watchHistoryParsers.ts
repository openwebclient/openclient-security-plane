import type { DynamoRecord } from '#src/storage/dynamoClient';
import { isWatchHistoryRecord } from './watchHistoryGuards.ts';
import {
  WATCH_HISTORY_SCHEMA_VERSION,
  WATCH_HISTORY_STATUS,
  type RecordWatchProgressInput,
  type WatchHistoryPolicyConfig,
  type WatchHistoryRecord,
} from './watchHistoryTypes.ts';

export const WATCH_HISTORY_PK_PREFIX = 'WATCH_HISTORY#';
export const WATCH_HISTORY_EVT_PK_PREFIX = 'WATCH_HISTORY_EVT#';

export function toHistoryPk(accountId: string, profileId: string): string {
  return `${WATCH_HISTORY_PK_PREFIX}${accountId}#${profileId}`;
}

export function toHistorySk(mediaId: string): string {
  return `ITEM#${mediaId}`;
}

export function toEventReceiptPk(accountId: string, profileId: string): string {
  return `${WATCH_HISTORY_EVT_PK_PREFIX}${accountId}#${profileId}`;
}

export function toEventReceiptSk(clientEventId: string): string {
  return `EVT#${clientEventId}`;
}

/** Computes server-side progressRatio, completion, and resume eligibility. */
export function buildWatchHistoryRecord(
  input: RecordWatchProgressInput,
  existing: WatchHistoryRecord | null,
  policy: WatchHistoryPolicyConfig,
  nowEpochSec: number,
): WatchHistoryRecord {
  const progressRatio = Math.min(1, Math.max(0, Number((input.positionSeconds / input.durationSeconds).toFixed(6))));
  const completed = progressRatio >= policy.completionRatio;
  const status = completed ? WATCH_HISTORY_STATUS.COMPLETED : WATCH_HISTORY_STATUS.IN_PROGRESS;
  const resumeEligible = !completed && input.positionSeconds >= policy.resumeThresholdSeconds;
  const updatedAtEpochSec = input.updatedAtEpochSec ?? nowEpochSec;
  const ttlSeconds = input.ttlSeconds ?? policy.defaultTtlSeconds;

  return {
    schemaVersion: WATCH_HISTORY_SCHEMA_VERSION,
    accountId: input.accountId,
    profileId: input.profileId,
    mediaId: input.mediaId,
    clientEventId: input.clientEventId,
    positionSeconds: input.positionSeconds,
    durationSeconds: input.durationSeconds,
    progressRatio,
    status,
    resumeEligible,
    completed,
    ...(input.seriesId !== undefined ? { seriesId: input.seriesId } : {}),
    ...(input.seasonNumber !== undefined ? { seasonNumber: input.seasonNumber } : {}),
    ...(input.episodeNumber !== undefined ? { episodeNumber: input.episodeNumber } : {}),
    createdAtEpochSec: existing?.createdAtEpochSec ?? nowEpochSec,
    updatedAtEpochSec,
    ttl: nowEpochSec + ttlSeconds,
  };
}

/** Parses a DynamoDB row into a validated WatchHistoryRecord or null. */
export function parseWatchHistoryRecord(row: DynamoRecord | null): WatchHistoryRecord | null {
  if (!row || !isWatchHistoryRecord(row)) return null;

  return {
    schemaVersion: row.schemaVersion,
    accountId: row.accountId,
    profileId: row.profileId,
    mediaId: row.mediaId,
    clientEventId: row.clientEventId,
    positionSeconds: row.positionSeconds,
    durationSeconds: row.durationSeconds,
    progressRatio: row.progressRatio,
    status: row.status,
    resumeEligible: row.resumeEligible,
    completed: row.completed,
    ...(typeof row.seriesId === 'string' ? { seriesId: row.seriesId } : {}),
    ...(typeof row.seasonNumber === 'number' ? { seasonNumber: row.seasonNumber } : {}),
    ...(typeof row.episodeNumber === 'number' ? { episodeNumber: row.episodeNumber } : {}),
    createdAtEpochSec: row.createdAtEpochSec,
    updatedAtEpochSec: row.updatedAtEpochSec,
    ttl: row.ttl,
  };
}
