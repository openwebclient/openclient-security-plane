import { MATURITY_RATINGS, type MaturityRating } from '#src/constants/security';

/**
 * Domain types, limits, and safe defaults for the multi-profile & preferences service.
 */

export type { MaturityRating };
export type CaptionSize = 'small' | 'medium' | 'large';
export type PlaybackQuality = 'auto' | '720p' | '1080p' | '4k';

export const PROFILE_SCHEMA_VERSION = '1.0.0' as const;

/** Hard bounds enforced on profile counts, display names, PINs, and playback rates. */
export const PROFILE_LIMITS = Object.freeze({
  maxProfilesPerAccount: 8,
  minDisplayNameLength: 1,
  maxDisplayNameLength: 40,
  minPinLength: 4,
  maxPinLength: 6,
  maxPreferredPlaybackRate: 2.0,
  minPreferredPlaybackRate: 0.5,
} as const);

export const SUPPORTED_MATURITY_RATINGS: ReadonlyArray<MaturityRating> = Object.freeze(
  Object.values(MATURITY_RATINGS),
);

export const SUPPORTED_CAPTION_SIZES: ReadonlyArray<CaptionSize> = Object.freeze([
  'small',
  'medium',
  'large',
]);

export const SUPPORTED_PLAYBACK_QUALITIES: ReadonlyArray<PlaybackQuality> = Object.freeze([
  'auto',
  '720p',
  '1080p',
  '4k',
]);

/** Stored profile record in DynamoDB (`PROFILE#<accountId>`, `PROFILE#<profileId>`). */
export interface ProfileRecord {
  readonly schemaVersion: string;
  readonly accountId: string;
  readonly profileId: string;
  readonly displayName: string;
  readonly avatarId: string;
  readonly locale: string;
  readonly maturityRating: MaturityRating;
  readonly isKids: boolean;
  readonly pinSalt?: string;
  readonly pinHash?: string;
  readonly createdAtEpochSec: number;
  readonly updatedAtEpochSec: number;
}

/** Public-facing profile projection omitting sensitive PIN salt/hash material. */
export interface ProfilePublicView {
  readonly schemaVersion: string;
  readonly accountId: string;
  readonly profileId: string;
  readonly displayName: string;
  readonly avatarId: string;
  readonly locale: string;
  readonly maturityRating: MaturityRating;
  readonly isKids: boolean;
  readonly hasPin: boolean;
  readonly createdAtEpochSec: number;
  readonly updatedAtEpochSec: number;
}

/** Cross-device caption and playback preferences for a profile (`PREFS#<accountId>`, `PROFILE#<profileId>`). */
export interface ProfilePreferences {
  readonly schemaVersion: string;
  readonly accountId: string;
  readonly profileId: string;
  readonly captionsEnabled: boolean;
  readonly captionLanguage: string;
  readonly captionSize: CaptionSize;
  readonly audioLanguage: string;
  readonly autoplayNext: boolean;
  readonly playbackQuality: PlaybackQuality;
  readonly preferredPlaybackRate: number;
  readonly revision: number;
  readonly updatedAtEpochSec: number;
}

/** Safe cold-start defaults for profile caption and playback preferences. */
export const DEFAULT_PROFILE_PREFERENCES = Object.freeze({
  captionsEnabled: false,
  captionLanguage: 'en',
  captionSize: 'medium' as CaptionSize,
  audioLanguage: 'en',
  autoplayNext: true,
  playbackQuality: 'auto' as PlaybackQuality,
  preferredPlaybackRate: 1.0,
});

/** Input payload for creating a new viewer profile. */
export interface CreateProfileInput {
  readonly accountId: string;
  readonly displayName: string;
  readonly avatarId?: string;
  readonly locale?: string;
  readonly maturityRating?: MaturityRating;
  readonly isKids?: boolean;
  readonly pin?: string;
}

/** Input payload for updating mutable viewer profile metadata. */
export interface UpdateProfileInput {
  readonly displayName?: string;
  readonly avatarId?: string;
  readonly locale?: string;
  readonly maturityRating?: MaturityRating;
  readonly isKids?: boolean;
}

/** Input payload for setting, rotating, or clearing a parental-control PIN. */
export interface SetProfilePinInput {
  readonly newPin: string | null;
  readonly currentPin?: string;
}

/** Input payload for cross-device caption and playback preference synchronization. */
export interface SyncPreferencesInput {
  readonly captionsEnabled?: boolean;
  readonly captionLanguage?: string;
  readonly captionSize?: CaptionSize;
  readonly audioLanguage?: string;
  readonly autoplayNext?: boolean;
  readonly playbackQuality?: PlaybackQuality;
  readonly preferredPlaybackRate?: number;
  readonly expectedRevision?: number;
}

/** Result returned by maturity-rating boundary enforcement checks. */
export interface ContentRatingCheckResult {
  readonly allowed: boolean;
  readonly profileId: string;
  readonly profileMaturityRating: MaturityRating;
  readonly contentRating: MaturityRating;
  readonly pinOverrideUsed: boolean;
}
