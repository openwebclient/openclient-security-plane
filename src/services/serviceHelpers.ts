import {
  BEX_CODES,
  CORRUPT_TOKEN_PROVIDER_CODES,
  INSUFFICIENT_SCOPE_PROVIDER_CODES,
  MATURITY_RANK,
} from '../constants/security.ts';
import type { DynamoRecord } from '../storage/dynamoClient.ts';
import type { DeviceAuthorizationRecord, UserEntitlements } from '../types/domain.ts';
import { BusinessRestrictionError, UpstreamOAuthError } from '../types/errors/index.ts';

/**
 * Authorization request asserting entitlement, content rating, geo-fencing,
 * and DynamoDB-backed concurrent stream capacity before minting edge tokens.
 */
export interface PlaybackAuthorizeInput {
  accessToken: string;
  mediaId: string;
  requiresPremium?: boolean;
  maturityRating?: 'G' | 'PG' | 'PG-13' | 'TV-MA';
  allowedCountries?: ReadonlyArray<string>;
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

export function isCorruptTokenError(err: unknown): boolean {
  return err instanceof UpstreamOAuthError && CORRUPT_TOKEN_PROVIDER_CODES.includes(err.providerCode);
}

export function isInsufficientScopeError(err: unknown): boolean {
  return err instanceof UpstreamOAuthError && INSUFFICIENT_SCOPE_PROVIDER_CODES.includes(err.providerCode);
}

export function isRateLimitedError(err: unknown): boolean {
  return err instanceof UpstreamOAuthError && err.statusCode === 429;
}

export function evaluatePlaybackPolicyGates(
  input: PlaybackAuthorizeInput,
  entitlements: UserEntitlements,
): { code: string; message: string } | null {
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

  return null;
}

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
