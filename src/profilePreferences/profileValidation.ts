import { HTTP_STATUS } from '#src/constants/httpStatus';
import { SecurityDomainError } from '#src/errors/index';
import {
  PROFILE_LIMITS,
  SUPPORTED_CAPTION_SIZES,
  SUPPORTED_MATURITY_RATINGS,
  SUPPORTED_PLAYBACK_QUALITIES,
  type CaptionSize,
  type CreateProfileInput,
  type MaturityRating,
  type PlaybackQuality,
  type SyncPreferencesInput,
  type UpdateProfileInput,
} from './profileTypes.ts';

/** Canonical profile input validation error codes and defaults. */
export const PROFILE_VALIDATION_CODES = Object.freeze({
  INVALID_PROFILE_INPUT: 'INVALID_PROFILE_INPUT',
} as const);

/** Frozen cold-start defaults for profile creation inputs. */
export const PROFILE_VALIDATION_DEFAULTS = Object.freeze({
  AVATAR_ID: 'avatar-default',
  LOCALE: 'en-US',
  KIDS_MATURITY: 'PG',
  ADULT_MATURITY: 'TV-MA',
} as const);

const SAFE_ID_RE = /^[a-zA-Z0-9._:-]{1,64}$/;
const LOCALE_RE = /^[a-z]{2}(?:-[A-Z]{2})?$/;
const PIN_RE = new RegExp(`^\\d{${PROFILE_LIMITS.minPinLength},${PROFILE_LIMITS.maxPinLength}}$`);

const MATURITY_SET: ReadonlySet<unknown> = new Set(SUPPORTED_MATURITY_RATINGS);
const CAPTION_SIZE_SET: ReadonlySet<unknown> = new Set(SUPPORTED_CAPTION_SIZES);
const PLAYBACK_QUALITY_SET: ReadonlySet<unknown> = new Set(SUPPORTED_PLAYBACK_QUALITIES);

const invalidInput = (message: string): never => {
  throw new SecurityDomainError('Invalid Request', PROFILE_VALIDATION_CODES.INVALID_PROFILE_INPUT, message, HTTP_STATUS.BAD_REQUEST);
};

export const isValidMaturityRating = (value: unknown): value is MaturityRating => MATURITY_SET.has(value);
export const isValidCaptionSize = (value: unknown): value is CaptionSize => CAPTION_SIZE_SET.has(value);
export const isValidPlaybackQuality = (value: unknown): value is PlaybackQuality => PLAYBACK_QUALITY_SET.has(value);

export function assertValidIdentifier(value: string, label: string): string {
  const trimmed = value.trim();
  if (!SAFE_ID_RE.test(trimmed)) invalidInput(`${label} must match ${SAFE_ID_RE.source}.`);
  return trimmed;
}

export function validatePinFormat(pin: string, label = 'pin'): string {
  if (!PIN_RE.test(pin)) invalidInput(`${label} must be ${PROFILE_LIMITS.minPinLength}-${PROFILE_LIMITS.maxPinLength} numeric digits.`);
  return pin;
}

export function validateLocale(locale: string, label = 'locale'): string {
  const trimmed = locale.trim();
  if (!LOCALE_RE.test(trimmed)) invalidInput(`${label} must be BCP-47 like "en" or "en-US".`);
  return trimmed;
}

export function validateDisplayName(displayName: string): string {
  const trimmed = displayName.trim();
  if (trimmed.length < PROFILE_LIMITS.minDisplayNameLength || trimmed.length > PROFILE_LIMITS.maxDisplayNameLength) {
    invalidInput(`displayName must be ${PROFILE_LIMITS.minDisplayNameLength}-${PROFILE_LIMITS.maxDisplayNameLength} characters.`);
  }
  return trimmed;
}

export function validateCreateProfileInput(input: CreateProfileInput): {
  accountId: string;
  displayName: string;
  avatarId: string;
  locale: string;
  maturityRating: MaturityRating;
  isKids: boolean;
  pin?: string;
} {
  const accountId = assertValidIdentifier(input.accountId, 'accountId');
  const displayName = validateDisplayName(input.displayName);
  const avatarId = assertValidIdentifier(input.avatarId ?? PROFILE_VALIDATION_DEFAULTS.AVATAR_ID, 'avatarId');
  const locale = validateLocale(input.locale ?? PROFILE_VALIDATION_DEFAULTS.LOCALE);

  const isKids = Boolean(input.isKids ?? false);
  const maturityRating: MaturityRating = input.maturityRating ?? (isKids ? PROFILE_VALIDATION_DEFAULTS.KIDS_MATURITY : PROFILE_VALIDATION_DEFAULTS.ADULT_MATURITY);
  if (!isValidMaturityRating(maturityRating)) invalidInput('Unsupported maturityRating.');

  const pin = input.pin !== undefined ? validatePinFormat(input.pin) : undefined;
  return { accountId, displayName, avatarId, locale, maturityRating, isKids, ...(pin !== undefined ? { pin } : {}) };
}

export function validateUpdateProfileInput(input: UpdateProfileInput): UpdateProfileInput {
  if (input.displayName !== undefined) validateDisplayName(input.displayName);
  if (input.avatarId !== undefined) assertValidIdentifier(input.avatarId, 'avatarId');
  if (input.locale !== undefined) validateLocale(input.locale);
  if (input.maturityRating !== undefined && !isValidMaturityRating(input.maturityRating)) invalidInput('Unsupported maturityRating.');
  if (input.isKids !== undefined && typeof input.isKids !== 'boolean') invalidInput('isKids must be a boolean.');
  return input;
}

export function validateSyncPreferencesInput(input: SyncPreferencesInput): SyncPreferencesInput {
  if (input.captionLanguage !== undefined) validateLocale(input.captionLanguage, 'captionLanguage');
  if (input.audioLanguage !== undefined) validateLocale(input.audioLanguage, 'audioLanguage');
  if (input.captionSize !== undefined && !isValidCaptionSize(input.captionSize)) invalidInput('Unsupported captionSize.');
  if (input.playbackQuality !== undefined && !isValidPlaybackQuality(input.playbackQuality)) invalidInput('Unsupported playbackQuality.');

  if (input.preferredPlaybackRate !== undefined) {
    const rate = input.preferredPlaybackRate;
    if (!Number.isFinite(rate) || rate < PROFILE_LIMITS.minPreferredPlaybackRate || rate > PROFILE_LIMITS.maxPreferredPlaybackRate) {
      invalidInput(`preferredPlaybackRate must be between ${PROFILE_LIMITS.minPreferredPlaybackRate} and ${PROFILE_LIMITS.maxPreferredPlaybackRate}.`);
    }
  }
  if (input.expectedRevision !== undefined && (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0)) {
    invalidInput('expectedRevision must be a non-negative integer.');
  }
  return input;
}