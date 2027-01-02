import { PARTITION_PREFIXES } from '#src/constants/security';
import type { DynamoRecord } from '#src/storage/dynamoClient';
import {
  isValidCaptionSize,
  isValidMaturityRating,
  isValidPlaybackQuality,
} from './profileValidation.ts';
import {
  DEFAULT_PROFILE_PREFERENCES,
  PROFILE_SCHEMA_VERSION,
  type ProfilePreferences,
  type ProfilePublicView,
  type ProfileRecord,
} from './profileTypes.ts';

export function toProfilePk(accountId: string): string {
  return `${PARTITION_PREFIXES.PROFILE}${accountId}`;
}

export function toProfileSk(profileId: string): string {
  return `${PARTITION_PREFIXES.PROFILE}${profileId}`;
}

export function toPrefsPk(accountId: string): string {
  return `${PARTITION_PREFIXES.PREFS}${accountId}`;
}

export function toPrefsSk(profileId: string): string {
  return `${PARTITION_PREFIXES.PROFILE}${profileId}`;
}

export function toPublicProfileView(record: ProfileRecord): ProfilePublicView {
  return {
    schemaVersion: record.schemaVersion,
    accountId: record.accountId,
    profileId: record.profileId,
    displayName: record.displayName,
    avatarId: record.avatarId,
    locale: record.locale,
    maturityRating: record.maturityRating,
    isKids: record.isKids,
    hasPin: Boolean(record.pinSalt && record.pinHash),
    createdAtEpochSec: record.createdAtEpochSec,
    updatedAtEpochSec: record.updatedAtEpochSec,
  };
}

export function parseProfileRecord(record: DynamoRecord | null): ProfileRecord | null {
  if (!record) return null;
  const accountId = typeof record['accountId'] === 'string' ? record['accountId'] : null;
  const profileId = typeof record['profileId'] === 'string' ? record['profileId'] : null;
  const displayName = typeof record['displayName'] === 'string' ? record['displayName'] : null;
  const avatarId = typeof record['avatarId'] === 'string' ? record['avatarId'] : null;
  const locale = typeof record['locale'] === 'string' ? record['locale'] : null;

  const maturityRating = record['maturityRating'];
  const isKids = typeof record['isKids'] === 'boolean' ? record['isKids'] : false;
  const createdAtEpochSec = typeof record['createdAtEpochSec'] === 'number' ? record['createdAtEpochSec'] : null;
  const updatedAtEpochSec = typeof record['updatedAtEpochSec'] === 'number' ? record['updatedAtEpochSec'] : null;

  if (!accountId || !profileId || !displayName || !avatarId || !locale || !isValidMaturityRating(maturityRating)) {
    return null;
  }
  if (createdAtEpochSec === null || updatedAtEpochSec === null) return null;

  const pinSalt = typeof record['pinSalt'] === 'string' ? record['pinSalt'] : undefined;
  const pinHash = typeof record['pinHash'] === 'string' ? record['pinHash'] : undefined;

  return {
    schemaVersion: typeof record['schemaVersion'] === 'string' ? record['schemaVersion'] : PROFILE_SCHEMA_VERSION,
    accountId,
    profileId,
    displayName,
    avatarId,
    locale,
    maturityRating,
    isKids,
    ...(pinSalt ? { pinSalt } : {}),
    ...(pinHash ? { pinHash } : {}),
    createdAtEpochSec,
    updatedAtEpochSec,
  };
}

export function buildDefaultPreferences(
  accountId: string,
  profileId: string,
  updatedAtEpochSec = 0,
): ProfilePreferences {
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    accountId,
    profileId,
    ...DEFAULT_PROFILE_PREFERENCES,
    revision: 0,
    updatedAtEpochSec,
  };
}

export function parsePreferencesRecord(record: DynamoRecord | null): ProfilePreferences | null {
  if (!record) return null;
  const accountId = typeof record['accountId'] === 'string' ? record['accountId'] : null;
  const profileId = typeof record['profileId'] === 'string' ? record['profileId'] : null;
  if (!accountId || !profileId) return null;

  return {
    schemaVersion: typeof record['schemaVersion'] === 'string' ? record['schemaVersion'] : PROFILE_SCHEMA_VERSION,
    accountId,
    profileId,
    captionsEnabled: typeof record['captionsEnabled'] === 'boolean'
      ? record['captionsEnabled']
      : DEFAULT_PROFILE_PREFERENCES.captionsEnabled,
    captionLanguage: typeof record['captionLanguage'] === 'string'
      ? record['captionLanguage']
      : DEFAULT_PROFILE_PREFERENCES.captionLanguage,
    captionSize: isValidCaptionSize(record['captionSize'])
      ? record['captionSize']
      : DEFAULT_PROFILE_PREFERENCES.captionSize,
    audioLanguage: typeof record['audioLanguage'] === 'string'
      ? record['audioLanguage']
      : DEFAULT_PROFILE_PREFERENCES.audioLanguage,
    autoplayNext: typeof record['autoplayNext'] === 'boolean'
      ? record['autoplayNext']
      : DEFAULT_PROFILE_PREFERENCES.autoplayNext,
    playbackQuality: isValidPlaybackQuality(record['playbackQuality'])
      ? record['playbackQuality']
      : DEFAULT_PROFILE_PREFERENCES.playbackQuality,
    preferredPlaybackRate: typeof record['preferredPlaybackRate'] === 'number'
      ? record['preferredPlaybackRate']
      : DEFAULT_PROFILE_PREFERENCES.preferredPlaybackRate,
    revision: typeof record['revision'] === 'number' ? record['revision'] : 0,
    updatedAtEpochSec: typeof record['updatedAtEpochSec'] === 'number' ? record['updatedAtEpochSec'] : 0,
  };
}
