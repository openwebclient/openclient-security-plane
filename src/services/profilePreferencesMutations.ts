import { BEX_CODES, MATURITY_RANK, SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import { MS_PER_SECOND } from '#src/constants/time';
import { BusinessRestrictionError, SecurityDomainError } from '#src/errors/index';
import {
  buildDefaultPreferences,
  hashProfilePin,
  loadPreferences,
  loadProfile,
  PROFILE_SCHEMA_VERSION,
  savePreferences,
  saveProfile,
  toPublicProfileView,
  validatePinFormat,
  validateSyncPreferencesInput,
  verifyProfilePinHash,
  type ContentRatingCheckResult,
  type MaturityRating,
  type ProfilePreferences,
  type ProfilePublicView,
  type ProfileRecord,
  type SetProfilePinInput,
  type SyncPreferencesInput,
} from '#src/profilePreferences/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';

export async function requireProfile(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
): Promise<ProfileRecord> {
  const existing = await loadProfile(store, accountId, profileId);
  if (!existing) {
    throw new SecurityDomainError('Not Found', 'PROFILE_NOT_FOUND', `Profile ${profileId} not found.`, 404);
  }

  return existing;
}

export async function updateProfilePinRecord(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
  input: SetProfilePinInput,
  nowSec: number,
  emitAudit: (record: SecurityAuditRecord) => void,
): Promise<ProfilePublicView> {
  const existing = await requireProfile(store, accountId, profileId);
  if (existing.pinSalt && existing.pinHash) {
    if (!input.currentPin || !verifyProfilePinHash(input.currentPin, existing.pinSalt, existing.pinHash)) {
      throw new SecurityDomainError('Forbidden', 'INVALID_PROFILE_PIN', 'Current PIN is invalid.', 403);
    }
  }

  let nextPinFields: { pinSalt?: string; pinHash?: string } = {};
  if (input.newPin !== null) {
    validatePinFormat(input.newPin, 'newPin');
    nextPinFields = hashProfilePin(input.newPin);
  }

  const { pinSalt: _oldSalt, pinHash: _oldHash, ...rest } = existing;
  const updated: ProfileRecord = { ...rest, ...nextPinFields, updatedAtEpochSec: nowSec };
  await saveProfile(store, updated);

  emitAudit({
    timestamp: new Date(nowSec * MS_PER_SECOND).toISOString(),
    correlationId: `profile-${profileId}`,
    eventType: SECURITY_AUDIT_EVENTS.PROFILE_PIN_UPDATED,
    severity: 'INFO',
    details: { accountId, profileId, action: input.newPin === null ? 'cleared' : 'set' },
  });

  return toPublicProfileView(updated);
}

export function enforceProfileContentRating(
  profile: ProfileRecord,
  contentRating: MaturityRating,
  pin?: string,
): ContentRatingCheckResult {
  const profileRank = MATURITY_RANK[profile.maturityRating] ?? 1;
  const contentRank = MATURITY_RANK[contentRating] ?? 4;

  if (contentRank <= profileRank) {
    return { allowed: true, profileId: profile.profileId, profileMaturityRating: profile.maturityRating, contentRating, pinOverrideUsed: false };
  }

  if (!profile.isKids && pin && profile.pinSalt && profile.pinHash && verifyProfilePinHash(pin, profile.pinSalt, profile.pinHash)) {
    return { allowed: true, profileId: profile.profileId, profileMaturityRating: profile.maturityRating, contentRating, pinOverrideUsed: true };
  }

  throw new BusinessRestrictionError(
    BEX_CODES.MATURED_CONTENT,
    `Content rating ${contentRating} exceeds profile maturity limit ${profile.maturityRating}.`,
  );
}

export async function syncProfilePreferencesRecord(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
  input: SyncPreferencesInput,
  nowSec: number,
  emitAudit: (record: SecurityAuditRecord) => void,
): Promise<ProfilePreferences> {
  await requireProfile(store, accountId, profileId);
  validateSyncPreferencesInput(input);

  const current = (await loadPreferences(store, accountId, profileId)) ?? buildDefaultPreferences(accountId, profileId, nowSec);
  if (input.expectedRevision !== undefined && input.expectedRevision !== current.revision) {
    throw new SecurityDomainError(
      'Conflict',
      'PREFERENCES_REVISION_CONFLICT',
      `Expected revision ${input.expectedRevision}, current revision is ${current.revision}.`,
      409,
    );
  }

  const next: ProfilePreferences = {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    accountId,
    profileId,
    captionsEnabled: input.captionsEnabled ?? current.captionsEnabled,
    captionLanguage: input.captionLanguage ?? current.captionLanguage,
    captionSize: input.captionSize ?? current.captionSize,
    audioLanguage: input.audioLanguage ?? current.audioLanguage,
    autoplayNext: input.autoplayNext ?? current.autoplayNext,
    playbackQuality: input.playbackQuality ?? current.playbackQuality,
    preferredPlaybackRate: input.preferredPlaybackRate ?? current.preferredPlaybackRate,
    revision: current.revision + 1,
    updatedAtEpochSec: nowSec,
  };

  await savePreferences(store, next);
  emitAudit({
    timestamp: new Date(nowSec * MS_PER_SECOND).toISOString(),
    correlationId: `profile-${profileId}`,
    eventType: SECURITY_AUDIT_EVENTS.PROFILE_PREFERENCES_SYNCED,
    severity: 'INFO',
    details: { accountId, profileId, revision: next.revision },
  });

  return next;
}
