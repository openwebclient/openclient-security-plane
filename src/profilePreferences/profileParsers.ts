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

const readStr = (rec: DynamoRecord, key: string): string | null => (typeof rec[key] === 'string' ? rec[key] : null);
const readNum = (rec: DynamoRecord, key: string): number | null => (typeof rec[key] === 'number' ? rec[key] : null);
const readBool = (rec: DynamoRecord, key: string, fallback: boolean): boolean =>
  typeof rec[key] === 'boolean' ? rec[key] : fallback;

export const toProfilePk = (accountId: string): string => `${PARTITION_PREFIXES.PROFILE}${accountId}`;
export const toProfileSk = (profileId: string): string => `${PARTITION_PREFIXES.PROFILE}${profileId}`;
export const toPrefsPk = (accountId: string): string => `${PARTITION_PREFIXES.PREFS}${accountId}`;
export const toPrefsSk = (profileId: string): string => `${PARTITION_PREFIXES.PROFILE}${profileId}`;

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
  const [accountId, profileId, displayName, avatarId, locale] = [
    readStr(record, 'accountId'), readStr(record, 'profileId'),
    readStr(record, 'displayName'), readStr(record, 'avatarId'), readStr(record, 'locale'),
  ];
  const maturityRating = record['maturityRating'];
  const [createdAtEpochSec, updatedAtEpochSec] = [readNum(record, 'createdAtEpochSec'), readNum(record, 'updatedAtEpochSec')];

  if (!accountId || !profileId || !displayName || !avatarId || !locale || !isValidMaturityRating(maturityRating)) return null;
  if (createdAtEpochSec === null || updatedAtEpochSec === null) return null;

  const pinSalt = readStr(record, 'pinSalt') ?? undefined;
  const pinHash = readStr(record, 'pinHash') ?? undefined;
  return {
    schemaVersion: readStr(record, 'schemaVersion') ?? PROFILE_SCHEMA_VERSION,
    accountId, profileId, displayName, avatarId, locale, maturityRating,
    isKids: readBool(record, 'isKids', false),
    ...(pinSalt ? { pinSalt } : {}),
    ...(pinHash ? { pinHash } : {}),
    createdAtEpochSec, updatedAtEpochSec,
  };
}

export function buildDefaultPreferences(accountId: string, profileId: string, updatedAtEpochSec = 0): ProfilePreferences {
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    accountId, profileId,
    ...DEFAULT_PROFILE_PREFERENCES,
    revision: 0,
    updatedAtEpochSec,
  };
}

export function parsePreferencesRecord(record: DynamoRecord | null): ProfilePreferences | null {
  if (!record) return null;
  const [accountId, profileId] = [readStr(record, 'accountId'), readStr(record, 'profileId')];
  if (!accountId || !profileId) return null;

  return {
    schemaVersion: readStr(record, 'schemaVersion') ?? PROFILE_SCHEMA_VERSION,
    accountId, profileId,
    captionsEnabled: readBool(record, 'captionsEnabled', DEFAULT_PROFILE_PREFERENCES.captionsEnabled),
    captionLanguage: readStr(record, 'captionLanguage') ?? DEFAULT_PROFILE_PREFERENCES.captionLanguage,
    captionSize: isValidCaptionSize(record['captionSize']) ? record['captionSize'] : DEFAULT_PROFILE_PREFERENCES.captionSize,
    audioLanguage: readStr(record, 'audioLanguage') ?? DEFAULT_PROFILE_PREFERENCES.audioLanguage,
    autoplayNext: readBool(record, 'autoplayNext', DEFAULT_PROFILE_PREFERENCES.autoplayNext),
    playbackQuality: isValidPlaybackQuality(record['playbackQuality']) ? record['playbackQuality'] : DEFAULT_PROFILE_PREFERENCES.playbackQuality,
    preferredPlaybackRate: readNum(record, 'preferredPlaybackRate') ?? DEFAULT_PROFILE_PREFERENCES.preferredPlaybackRate,
    revision: readNum(record, 'revision') ?? 0,
    updatedAtEpochSec: readNum(record, 'updatedAtEpochSec') ?? 0,
  };
}