import { SAFE_IDENTIFIER_128_PATTERN } from '#src/constants/index';
import { WatchHistoryError } from './WatchHistoryError.ts';
import {
  DEFAULT_WATCH_HISTORY_POLICY,
  WATCH_HISTORY_ERROR_CODES,
  WATCH_HISTORY_LIMITS,
  type RecordWatchProgressInput,
  type WatchHistoryPolicyConfig,
} from './watchHistoryTypes.ts';

/** Validates and normalizes an opaque identifier (accountId, profileId, mediaId, clientEventId). */
export function assertValidIdentifier(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new WatchHistoryError(WATCH_HISTORY_ERROR_CODES.INVALID_INPUT, `${field} must be a string.`, 400);
  }

  const trimmed = value.trim();
  if (!SAFE_IDENTIFIER_128_PATTERN.test(trimmed)) {
    throw new WatchHistoryError(
      WATCH_HISTORY_ERROR_CODES.INVALID_INPUT,
      `${field} must be 1-128 safe characters (alphanumeric, ., _, :, -).`,
      400,
    );
  }

  return trimmed;
}

function assertPositiveIntIfPresent(value: unknown, field: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new WatchHistoryError(
      WATCH_HISTORY_ERROR_CODES.INVALID_INPUT,
      `${field} must be a non-negative integer.`,
      400,
    );
  }
  return value;
}

/** Resolves policy configuration with explicit overrides taking precedence over defaults. */
export function resolveWatchHistoryPolicy(
  overrides?: Partial<WatchHistoryPolicyConfig>,
): WatchHistoryPolicyConfig {
  const resumeThresholdSeconds =
    overrides?.resumeThresholdSeconds ?? DEFAULT_WATCH_HISTORY_POLICY.resumeThresholdSeconds;
  const completionRatio = overrides?.completionRatio ?? DEFAULT_WATCH_HISTORY_POLICY.completionRatio;
  const defaultTtlSeconds =
    overrides?.defaultTtlSeconds ?? DEFAULT_WATCH_HISTORY_POLICY.defaultTtlSeconds;

  if (!Number.isFinite(resumeThresholdSeconds) || resumeThresholdSeconds < WATCH_HISTORY_LIMITS.minResumeThresholdSeconds) {
    throw new WatchHistoryError(
      WATCH_HISTORY_ERROR_CODES.INVALID_INPUT,
      'resumeThresholdSeconds must be a finite non-negative number.',
      400,
    );
  }
  if (!Number.isFinite(completionRatio) || completionRatio <= 0 || completionRatio > 1) {
    throw new WatchHistoryError(
      WATCH_HISTORY_ERROR_CODES.INVALID_INPUT,
      'completionRatio must be within (0, 1].',
      400,
    );
  }
  if (!Number.isFinite(defaultTtlSeconds) || defaultTtlSeconds < WATCH_HISTORY_LIMITS.minTtlSeconds) {
    throw new WatchHistoryError(
      WATCH_HISTORY_ERROR_CODES.INVALID_INPUT,
      `defaultTtlSeconds must be >= ${WATCH_HISTORY_LIMITS.minTtlSeconds}.`,
      400,
    );
  }

  return Object.freeze({ resumeThresholdSeconds, completionRatio, defaultTtlSeconds });
}

/** Validates and normalizes a watch progress write payload. */
export function validateWatchProgressInput(input: RecordWatchProgressInput): RecordWatchProgressInput {
  const accountId = assertValidIdentifier(input.accountId, 'accountId');
  const profileId = assertValidIdentifier(input.profileId, 'profileId');
  const mediaId = assertValidIdentifier(input.mediaId, 'mediaId');
  const clientEventId = assertValidIdentifier(input.clientEventId, 'clientEventId');

  if (
    !Number.isFinite(input.durationSeconds) ||
    input.durationSeconds < WATCH_HISTORY_LIMITS.minDurationSeconds ||
    input.durationSeconds > WATCH_HISTORY_LIMITS.maxDurationSeconds
  ) {
    throw new WatchHistoryError(
      WATCH_HISTORY_ERROR_CODES.INVALID_INPUT,
      `durationSeconds must be between ${WATCH_HISTORY_LIMITS.minDurationSeconds} and ${WATCH_HISTORY_LIMITS.maxDurationSeconds}.`,
      400,
    );
  }

  if (
    !Number.isFinite(input.positionSeconds) ||
    input.positionSeconds < WATCH_HISTORY_LIMITS.minPositionSeconds ||
    input.positionSeconds > input.durationSeconds
  ) {
    throw new WatchHistoryError(
      WATCH_HISTORY_ERROR_CODES.INVALID_INPUT,
      'positionSeconds must be finite and within [0, durationSeconds].',
      400,
    );
  }

  const seriesId = input.seriesId !== undefined ? assertValidIdentifier(input.seriesId, 'seriesId') : undefined;
  const seasonNumber = assertPositiveIntIfPresent(input.seasonNumber, 'seasonNumber');
  const episodeNumber = assertPositiveIntIfPresent(input.episodeNumber, 'episodeNumber');

  if (input.ttlSeconds !== undefined) {
    if (!Number.isFinite(input.ttlSeconds) || input.ttlSeconds < WATCH_HISTORY_LIMITS.minTtlSeconds) {
      throw new WatchHistoryError(
        WATCH_HISTORY_ERROR_CODES.INVALID_INPUT,
        `ttlSeconds must be >= ${WATCH_HISTORY_LIMITS.minTtlSeconds}.`,
        400,
      );
    }
  }

  return {
    accountId,
    profileId,
    mediaId,
    clientEventId,
    positionSeconds: input.positionSeconds,
    durationSeconds: input.durationSeconds,
    ...(seriesId !== undefined ? { seriesId } : {}),
    ...(seasonNumber !== undefined ? { seasonNumber } : {}),
    ...(episodeNumber !== undefined ? { episodeNumber } : {}),
    ...(input.updatedAtEpochSec !== undefined ? { updatedAtEpochSec: input.updatedAtEpochSec } : {}),
    ...(input.ttlSeconds !== undefined ? { ttlSeconds: input.ttlSeconds } : {}),
  };
}
