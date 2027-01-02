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

const SAFE_ID_RE = /^[a-zA-Z0-9._:-]{1,64}$/;
const LOCALE_RE = /^[a-z]{2}(?:-[A-Z]{2})?$/;
const PIN_RE = new RegExp(`^\\d{${PROFILE_LIMITS.minPinLength},${PROFILE_LIMITS.maxPinLength}}$`);

export function isValidMaturityRating(value: unknown): value is MaturityRating {
  return typeof value === 'string' && (SUPPORTED_MATURITY_RATINGS as ReadonlyArray<string>).includes(value);
}

export function isValidCaptionSize(value: unknown): value is CaptionSize {
  return typeof value === 'string' && (SUPPORTED_CAPTION_SIZES as ReadonlyArray<string>).includes(value);
}

export function isValidPlaybackQuality(value: unknown): value is PlaybackQuality {
  return typeof value === 'string' && (SUPPORTED_PLAYBACK_QUALITIES as ReadonlyArray<string>).includes(value);
}

export function assertValidIdentifier(value: string, label: string): string {
  const trimmed = value.trim();
  if (!SAFE_ID_RE.test(trimmed)) {
    throw new SecurityDomainError('Invalid Request', 'INVALID_PROFILE_INPUT', `${label} must match ${SAFE_ID_RE.source}.`, 400);
  }

  return trimmed;
}

export function validatePinFormat(pin: string, label = 'pin'): string {
  if (!PIN_RE.test(pin)) {
    throw new SecurityDomainError(
      'Invalid Request',
      'INVALID_PROFILE_INPUT',
      `${label} must be ${PROFILE_LIMITS.minPinLength}-${PROFILE_LIMITS.maxPinLength} numeric digits.`,
      400,
    );
  }

  return pin;
}

export function validateLocale(locale: string, label = 'locale'): string {
  const trimmed = locale.trim();
  if (!LOCALE_RE.test(trimmed)) {
    throw new SecurityDomainError('Invalid Request', 'INVALID_PROFILE_INPUT', `${label} must be BCP-47 like "en" or "en-US".`, 400);
  }

  return trimmed;
}

export function validateDisplayName(displayName: string): string {
  const trimmed = displayName.trim();
  if (trimmed.length < PROFILE_LIMITS.minDisplayNameLength || trimmed.length > PROFILE_LIMITS.maxDisplayNameLength) {
    throw new SecurityDomainError(
      'Invalid Request',
      'INVALID_PROFILE_INPUT',
      `displayName must be ${PROFILE_LIMITS.minDisplayNameLength}-${PROFILE_LIMITS.maxDisplayNameLength} characters.`,
      400,
    );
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
  const avatarId = assertValidIdentifier(input.avatarId ?? 'avatar-default', 'avatarId');
  const locale = validateLocale(input.locale ?? 'en-US');

  const isKids = Boolean(input.isKids ?? false);
  const maturityRating: MaturityRating = input.maturityRating ?? (isKids ? 'PG' : 'TV-MA');
  if (!isValidMaturityRating(maturityRating)) {
    throw new SecurityDomainError('Invalid Request', 'INVALID_PROFILE_INPUT', 'Unsupported maturityRating.', 400);
  }

  const pin = input.pin !== undefined ? validatePinFormat(input.pin) : undefined;

  return { accountId, displayName, avatarId, locale, maturityRating, isKids, ...(pin !== undefined ? { pin } : {}) };
}

export function validateUpdateProfileInput(input: UpdateProfileInput): UpdateProfileInput {
  if (input.displayName !== undefined) validateDisplayName(input.displayName);
  if (input.avatarId !== undefined) assertValidIdentifier(input.avatarId, 'avatarId');
  if (input.locale !== undefined) validateLocale(input.locale);
  if (input.maturityRating !== undefined && !isValidMaturityRating(input.maturityRating)) {
    throw new SecurityDomainError('Invalid Request', 'INVALID_PROFILE_INPUT', 'Unsupported maturityRating.', 400);
  }
  if (input.isKids !== undefined && typeof input.isKids !== 'boolean') {
    throw new SecurityDomainError('Invalid Request', 'INVALID_PROFILE_INPUT', 'isKids must be a boolean.', 400);
  }

  return input;
}

export function validateSyncPreferencesInput(input: SyncPreferencesInput): SyncPreferencesInput {
  if (input.captionLanguage !== undefined) validateLocale(input.captionLanguage, 'captionLanguage');
  if (input.audioLanguage !== undefined) validateLocale(input.audioLanguage, 'audioLanguage');
  if (input.captionSize !== undefined && !isValidCaptionSize(input.captionSize)) {
    throw new SecurityDomainError('Invalid Request', 'INVALID_PROFILE_INPUT', 'Unsupported captionSize.', 400);
  }

  if (input.playbackQuality !== undefined && !isValidPlaybackQuality(input.playbackQuality)) {
    throw new SecurityDomainError('Invalid Request', 'INVALID_PROFILE_INPUT', 'Unsupported playbackQuality.', 400);
  }

  if (input.preferredPlaybackRate !== undefined) {
    const rate = input.preferredPlaybackRate;
    if (!Number.isFinite(rate) || rate < PROFILE_LIMITS.minPreferredPlaybackRate || rate > PROFILE_LIMITS.maxPreferredPlaybackRate) {
      throw new SecurityDomainError(
        'Invalid Request',
        'INVALID_PROFILE_INPUT',
        `preferredPlaybackRate must be between ${PROFILE_LIMITS.minPreferredPlaybackRate} and ${PROFILE_LIMITS.maxPreferredPlaybackRate}.`,
        400,
      );
    }
  }
  if (input.expectedRevision !== undefined && (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0)) {
    throw new SecurityDomainError('Invalid Request', 'INVALID_PROFILE_INPUT', 'expectedRevision must be a non-negative integer.', 400);
  }

  return input;
}
