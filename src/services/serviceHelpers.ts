import type { BexErrorCode } from '#contracts/index';
import {
  BEX_CODES,
  CORRUPT_TOKEN_PROVIDER_CODES,
  INSUFFICIENT_SCOPE_PROVIDER_CODES,
  MATURITY_RANK,
  type MaturityRating,
} from '#src/constants/security';
import { BusinessRestrictionError, UpstreamOAuthError } from '#src/errors/index';
import type { DynamoRecord } from '#src/storage/dynamoClient';
import type { DeviceAuthorizationRecord, UserEntitlements } from '#src/types/domain';

/**
 * Authorization request asserting entitlement, content rating, geo-fencing,
 * and DynamoDB-backed concurrent stream capacity before minting edge tokens.
 */
export interface PlaybackAuthorizeInput {
  accessToken: string;
  mediaId: string;
  requiresPremium?: boolean;
  maturityRating?: MaturityRating;
  allowedCountries?: ReadonlyArray<string>;
  deviceClass?: string;
  allowedDeviceClasses?: ReadonlyArray<string>;
}

/**
 * Non-secret connection metadata exposed by the OAuth vault status endpoint.
 */
export interface OAuthVaultStatus {
  connected: boolean;
  provider: string;
  scope?: string;
  expiresAtEpochSec?: number;
  refreshScheduledAtEpochSec?: number;
}

/**
 * Stored DynamoDB record representing an RFC 8628 device activation challenge.
 */
export interface StoredDeviceRecord extends DynamoRecord, DeviceAuthorizationRecord {}

/**
 * Stored DynamoDB record tracking a rotating refresh-token family for replay detection.
 */
export interface StoredTokenFamily extends DynamoRecord {
  familyId: string;
  userId: string;
  deviceId: string;
  entitlements: UserEntitlements;
  generation: number;
  activeTokenHash: string;
  previousTokenHashes: string[];
  revoked: boolean;
}

/**
 * Verified access JWT payload claims consumed by playback authorization.
 */
export interface AccessTokenClaims extends Record<string, unknown> {
  sub: string;
  deviceId: string;
  entitlements: UserEntitlements;
}

/**
 * Stored DynamoDB record representing an active concurrent playback lease.
 */
export interface StoredLeaseRecord extends DynamoRecord {
  leaseId: string;
  userId: string;
  deviceId: string;
  mediaId: string;
}

/**
 * Stored DynamoDB record holding a KMS-encrypted partner OAuth credential envelope.
 */
export interface StoredVaultRecord extends DynamoRecord {
  userId: string;
  provider: string;
  scope: string;
  expiresAtEpochSec: number;
  encryptedPayload: string;
}

/** Predicate checking whether an upstream OAuth fault represents an invalid/corrupt token. */
export function isCorruptTokenError(err: unknown): boolean {
  return err instanceof UpstreamOAuthError && CORRUPT_TOKEN_PROVIDER_CODES.includes(err.providerCode);
}

/** Predicate checking whether an upstream OAuth fault represents insufficient OAuth scopes. */
export function isInsufficientScopeError(err: unknown): boolean {
  return err instanceof UpstreamOAuthError && INSUFFICIENT_SCOPE_PROVIDER_CODES.includes(err.providerCode);
}

/** Predicate checking whether an upstream OAuth fault represents HTTP 429 rate limiting. */
export function isRateLimitedError(err: unknown): boolean {
  return err instanceof UpstreamOAuthError && err.statusCode === 429;
}

/** Evaluates subscription, maturity, and geo-fencing policy rules against user entitlements. */
export function evaluatePlaybackPolicyGates(
  input: PlaybackAuthorizeInput,
  entitlements: UserEntitlements,
): { code: BexErrorCode; message: string } | null {
  if (input.requiresPremium && !entitlements.isPremium) {
    return { code: BEX_CODES.PREMIUM_REQUIRED, message: 'Active premium subscription required.' };
  }

  const requiredRank = MATURITY_RANK[input.maturityRating ?? 'G'] ?? 1;
  const allowedRank = MATURITY_RANK[entitlements.maxMaturityRating] ?? 1;
  if (requiredRank > allowedRank) {
    return { code: BEX_CODES.MATURED_CONTENT, message: 'Title exceeds profile maturity rating.' };
  }

  if (input.allowedCountries && input.allowedCountries.length > 0 && !input.allowedCountries.includes(entitlements.countryCode)) {
    return { code: BEX_CODES.GEO_LOCATION, message: 'Title is unavailable in this territory.' };
  }

  if (
    input.allowedDeviceClasses &&
    input.allowedDeviceClasses.length > 0 &&
    !input.allowedDeviceClasses.includes(input.deviceClass ?? 'web')
  ) {
    return { code: BEX_CODES.DEVICE_NOT_ENTITLED, message: 'Device class is not entitled for this title.' };
  }

  return null;
}

/** Throws `BusinessRestrictionError` (`403`) if playback violates entitlement, maturity, or geo policy. */
export function assertPlaybackPolicy(
  input: PlaybackAuthorizeInput,
  entitlements: UserEntitlements,
  onBlock: (reason: string) => void,
): void {
  const violation = evaluatePlaybackPolicyGates(input, entitlements);
  if (!violation) return;

  onBlock(violation.code);
  throw new BusinessRestrictionError(violation.code, violation.message, 403);
}
