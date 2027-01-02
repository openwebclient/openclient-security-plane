import crypto from 'node:crypto';
import { SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import { MS_PER_SECOND } from '#src/constants/time';
import { SecurityDomainError } from '#src/errors/index';
import {
  hashProfilePin,
  listAccountProfiles,
  PROFILE_LIMITS,
  PROFILE_SCHEMA_VERSION,
  saveProfile,
  toPublicProfileView,
  validateCreateProfileInput,
  validateUpdateProfileInput,
  type CreateProfileInput,
  type ProfilePublicView,
  type ProfileRecord,
  type UpdateProfileInput,
} from '#src/profilePreferences/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import { requireProfile } from './profilePreferencesMutations.ts';

export async function createProfileRecord(
  store: DynamoDocumentStore,
  input: CreateProfileInput,
  nowSec: number,
  emitAudit: (record: SecurityAuditRecord) => void,
): Promise<ProfilePublicView> {
  const valid = validateCreateProfileInput(input);
  const existing = await listAccountProfiles(store, valid.accountId);
  if (existing.length >= PROFILE_LIMITS.maxProfilesPerAccount) {
    throw new SecurityDomainError(
      'Conflict',
      'MAX_PROFILES_EXCEEDED',
      `Account ${valid.accountId} reached max ${PROFILE_LIMITS.maxProfilesPerAccount} profiles.`,
      409,
    );
  }

  const profileId = `prof-${crypto.randomUUID().slice(0, 12)}`;
  const pinFields = valid.pin ? hashProfilePin(valid.pin) : {};
  const record: ProfileRecord = {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    accountId: valid.accountId,
    profileId,
    displayName: valid.displayName,
    avatarId: valid.avatarId,
    locale: valid.locale,
    maturityRating: valid.maturityRating,
    isKids: valid.isKids,
    ...pinFields,
    createdAtEpochSec: nowSec,
    updatedAtEpochSec: nowSec,
  };

  await saveProfile(store, record);
  emitAudit({
    timestamp: new Date(nowSec * MS_PER_SECOND).toISOString(),
    correlationId: `profile-${profileId}`,
    eventType: SECURITY_AUDIT_EVENTS.PROFILE_CREATED,
    severity: 'INFO',
    details: { accountId: valid.accountId, profileId, maturityRating: record.maturityRating, isKids: record.isKids },
  });

  return toPublicProfileView(record);
}

export async function updateProfileRecord(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
  input: UpdateProfileInput,
  nowSec: number,
  emitAudit: (record: SecurityAuditRecord) => void,
): Promise<ProfilePublicView> {
  validateUpdateProfileInput(input);
  const existing = await requireProfile(store, accountId, profileId);

  const updated: ProfileRecord = {
    ...existing,
    displayName: input.displayName !== undefined ? input.displayName.trim() : existing.displayName,
    avatarId: input.avatarId !== undefined ? input.avatarId.trim() : existing.avatarId,
    locale: input.locale !== undefined ? input.locale.trim() : existing.locale,
    maturityRating: input.maturityRating ?? existing.maturityRating,
    isKids: input.isKids ?? existing.isKids,
    updatedAtEpochSec: nowSec,
  };

  await saveProfile(store, updated);
  emitAudit({
    timestamp: new Date(nowSec * MS_PER_SECOND).toISOString(),
    correlationId: `profile-${profileId}`,
    eventType: SECURITY_AUDIT_EVENTS.PROFILE_UPDATED,
    severity: 'INFO',
    details: { accountId, profileId, maturityRating: updated.maturityRating, isKids: updated.isKids },
  });

  return toPublicProfileView(updated);
}
