import {
  WATCH_HISTORY_ERROR_CODES,
  WATCH_HISTORY_STATUS,
  type RecordWatchProgressInput,
  type WatchHistoryErrorCode,
  type WatchHistoryRecord,
  type WatchHistoryStatus,
} from './watchHistoryTypes.ts';

const STATUS_VALUES: ReadonlySet<string> = new Set(Object.values(WATCH_HISTORY_STATUS));
const ERROR_CODE_VALUES: ReadonlySet<string> = new Set(Object.values(WATCH_HISTORY_ERROR_CODES));

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Type guard for canonical watch-history lifecycle statuses. */
export function isWatchHistoryStatus(value: unknown): value is WatchHistoryStatus {
  return typeof value === 'string' && STATUS_VALUES.has(value);
}

/** Type guard for canonical watch-history error codes. */
export function isWatchHistoryErrorCode(value: unknown): value is WatchHistoryErrorCode {
  return typeof value === 'string' && ERROR_CODE_VALUES.has(value);
}

/** Type guard for a persisted WatchHistoryRecord. */
export function isWatchHistoryRecord(value: unknown): value is WatchHistoryRecord {
  if (!isPlainObject(value)) return false;

  const hasRequiredStrings =
    isNonEmptyString(value['schemaVersion']) &&
    isNonEmptyString(value['accountId']) &&
    isNonEmptyString(value['profileId']) &&
    isNonEmptyString(value['mediaId']) &&
    isNonEmptyString(value['clientEventId']);

  const hasRequiredNumbers =
    isFiniteNumber(value['positionSeconds']) &&
    isFiniteNumber(value['durationSeconds']) &&
    isFiniteNumber(value['progressRatio']) &&
    isFiniteNumber(value['createdAtEpochSec']) &&
    isFiniteNumber(value['updatedAtEpochSec']) &&
    isFiniteNumber(value['ttl']);

  const hasRequiredFlags =
    isWatchHistoryStatus(value['status']) &&
    typeof value['resumeEligible'] === 'boolean' &&
    typeof value['completed'] === 'boolean';

  return hasRequiredStrings && hasRequiredNumbers && hasRequiredFlags;
}

/** Type guard for RecordWatchProgressInput payloads. */
export function isRecordWatchProgressInput(value: unknown): value is RecordWatchProgressInput {
  if (!isPlainObject(value)) return false;

  return (
    isNonEmptyString(value['accountId']) &&
    isNonEmptyString(value['profileId']) &&
    isNonEmptyString(value['mediaId']) &&
    isNonEmptyString(value['clientEventId']) &&
    isFiniteNumber(value['positionSeconds']) &&
    isFiniteNumber(value['durationSeconds'])
  );
}
