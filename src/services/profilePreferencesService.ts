import { SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import { MS_PER_SECOND } from '#src/constants/time';
import { SecurityDomainError } from '#src/errors/index';
import {
  assertValidIdentifier,
  buildDefaultPreferences,
  deleteProfileAndPrefs,
  isValidMaturityRating,
  listAccountProfiles,
  loadPreferences,
  toPublicProfileView,
  verifyProfilePinHash,
  type ContentRatingCheckResult,
  type CreateProfileInput,
  type MaturityRating,
  type ProfilePreferences,
  type ProfilePublicView,
  type SetProfilePinInput,
  type SyncPreferencesInput,
  type UpdateProfileInput,
} from '#src/profilePreferences/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import { createProfileRecord, updateProfileRecord } from './profileCrudMutations.ts';
import {
  enforceProfileContentRating,
  requireProfile,
  syncProfilePreferencesRecord,
  updateProfilePinRecord,
} from './profilePreferencesMutations.ts';

/** Multi-profile CRUD, salted PIN parental controls, rating checks, and cross-device preference sync. */
export class ProfilePreferencesService {
  private readonly store: DynamoDocumentStore;
  private readonly nowEpochSec: () => number;
  private readonly emitAudit: (record: SecurityAuditRecord) => void;

  constructor(store: DynamoDocumentStore, nowEpochSec: () => number, emitAudit: (record: SecurityAuditRecord) => void) {
    this.store = store;
    this.nowEpochSec = nowEpochSec;
    this.emitAudit = emitAudit;
  }

  createProfile(input: CreateProfileInput): Promise<ProfilePublicView> {
    return createProfileRecord(this.store, input, this.nowEpochSec(), this.emitAudit);
  }

  async listProfiles(accountId: string): Promise<ReadonlyArray<ProfilePublicView>> {
    const records = await listAccountProfiles(this.store, assertValidIdentifier(accountId, 'accountId'));

    return records.map(toPublicProfileView);
  }

  async getProfile(accountId: string, profileId: string): Promise<ProfilePublicView> {
    const cleanAccount = assertValidIdentifier(accountId, 'accountId');
    const cleanProfile = assertValidIdentifier(profileId, 'profileId');

    return toPublicProfileView(await requireProfile(this.store, cleanAccount, cleanProfile));
  }

  updateProfile(accountId: string, profileId: string, input: UpdateProfileInput): Promise<ProfilePublicView> {
    const cleanAccount = assertValidIdentifier(accountId, 'accountId');
    const cleanProfile = assertValidIdentifier(profileId, 'profileId');

    return updateProfileRecord(this.store, cleanAccount, cleanProfile, input, this.nowEpochSec(), this.emitAudit);
  }

  async deleteProfile(accountId: string, profileId: string): Promise<{ deleted: true; profileId: string }> {
    const cleanAccount = assertValidIdentifier(accountId, 'accountId');
    const cleanProfile = assertValidIdentifier(profileId, 'profileId');
    await requireProfile(this.store, cleanAccount, cleanProfile);
    await deleteProfileAndPrefs(this.store, cleanAccount, cleanProfile);
    this.emitAudit({
      timestamp: new Date(this.nowEpochSec() * MS_PER_SECOND).toISOString(),
      correlationId: `profile-${cleanProfile}`,
      eventType: SECURITY_AUDIT_EVENTS.PROFILE_DELETED,
      severity: 'INFO',
      details: { accountId: cleanAccount, profileId: cleanProfile },
    });

    return { deleted: true, profileId: cleanProfile };
  }

  setProfilePin(accountId: string, profileId: string, input: SetProfilePinInput): Promise<ProfilePublicView> {
    const cleanAccount = assertValidIdentifier(accountId, 'accountId');
    const cleanProfile = assertValidIdentifier(profileId, 'profileId');

    return updateProfilePinRecord(this.store, cleanAccount, cleanProfile, input, this.nowEpochSec(), this.emitAudit);
  }

  async verifyProfilePin(accountId: string, profileId: string, pin: string): Promise<{ verified: boolean }> {
    const cleanAccount = assertValidIdentifier(accountId, 'accountId');
    const cleanProfile = assertValidIdentifier(profileId, 'profileId');
    const existing = await requireProfile(this.store, cleanAccount, cleanProfile);
    if (!existing.pinSalt || !existing.pinHash) {
      throw new SecurityDomainError('Invalid Request', 'PROFILE_PIN_NOT_SET', 'Profile does not have a PIN configured.', 400);
    }

    const verified = verifyProfilePinHash(pin, existing.pinSalt, existing.pinHash);
    this.emitAudit({
      timestamp: new Date(this.nowEpochSec() * MS_PER_SECOND).toISOString(),
      correlationId: `profile-${cleanProfile}`,
      eventType: SECURITY_AUDIT_EVENTS.PROFILE_PIN_VERIFIED,
      severity: verified ? 'INFO' : 'WARN',
      details: { accountId: cleanAccount, profileId: cleanProfile, verified },
    });

    return { verified };
  }

  async checkContentRating(accountId: string, profileId: string, contentRating: MaturityRating, pin?: string): Promise<ContentRatingCheckResult> {
    if (!isValidMaturityRating(contentRating)) {
      throw new SecurityDomainError('Invalid Request', 'INVALID_PROFILE_INPUT', 'Unsupported contentRating.', 400);
    }
    const cleanAccount = assertValidIdentifier(accountId, 'accountId');
    const cleanProfile = assertValidIdentifier(profileId, 'profileId');

    return enforceProfileContentRating(await requireProfile(this.store, cleanAccount, cleanProfile), contentRating, pin);
  }

  async getPreferences(accountId: string, profileId: string): Promise<ProfilePreferences> {
    const cleanAccount = assertValidIdentifier(accountId, 'accountId');
    const cleanProfile = assertValidIdentifier(profileId, 'profileId');
    await requireProfile(this.store, cleanAccount, cleanProfile);

    return (await loadPreferences(this.store, cleanAccount, cleanProfile))
      ?? buildDefaultPreferences(cleanAccount, cleanProfile, this.nowEpochSec());
  }

  syncPreferences(accountId: string, profileId: string, input: SyncPreferencesInput): Promise<ProfilePreferences> {
    const cleanAccount = assertValidIdentifier(accountId, 'accountId');
    const cleanProfile = assertValidIdentifier(profileId, 'profileId');

    return syncProfilePreferencesRecord(this.store, cleanAccount, cleanProfile, input, this.nowEpochSec(), this.emitAudit);
  }
}
