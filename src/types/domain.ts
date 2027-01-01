import type { DeviceActivationStatus, MaturityRating } from '#src/constants/security';

/**
 * RFC 8628 device activation challenge displayed on Smart TVs and consoles.
 */
export interface DeviceAuthorizationRecord {
  challengeId?: string | undefined;
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  deviceId: string;
  clientClass: string;
  fingerprintHash?: string | undefined;
  status: DeviceActivationStatus;
  userId?: string | undefined;
  entitlements?: UserEntitlements | undefined;
  expiresAtEpochSec: number;
  intervalSec: number;
}

/**
 * Server-verified entitlement and content-policy profile bound to an authenticated user.
 */
export interface UserEntitlements {
  isPremium: boolean;
  maxConcurrentStreams: number;
  maxMaturityRating: MaturityRating;
  countryCode: string;
}

/**
 * Issued OAuth 2.1 token pair returned after device approval or refresh-token rotation.
 */
export interface IssuedTokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresInSec: number;
  familyId: string;
  generation: number;
}

import type { CloudFrontSignedCookies } from '#src/crypto/tokenUtils';

/**
 * Authoritative playback authorization grant bundling a lease, playback JWT, and edge cookies.
 */
export interface PlaybackAuthorizationGrant {
  leaseId: string;
  mediaId: string;
  playbackToken: string;
  drmLicenseToken: string;
  signedManifestUrl: string;
  cloudfrontCookies: CloudFrontSignedCookies;
  expiresAtEpochSec: number;
  activeLeaseCount: number;
  maxConcurrentStreams: number;
}

/**
 * Decrypted external partner OAuth credential envelope protected by KMS at rest.
 */
export interface OAuthPartnerCredential {
  provider: string;
  accessToken: string;
  refreshToken: string;
  expiresAtEpochSec: number;
  scope: string;
}

/**
 * Upstream OAuth refresh client contract injected into `OAuthVaultService`.
 */
export interface UpstreamOAuthClient {
  refreshToken(provider: string, refreshToken: string): Promise<{
    accessToken: string;
    refreshToken: string;
    expiresInSec: number;
    scope: string;
  }>;
}
