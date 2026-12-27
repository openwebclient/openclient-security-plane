/**
 * Runtime stage configuration validated synchronously at service startup.
 */
export interface SecurityPlaneConfig {
  stage: string;
  issuer: string;
  audience: string;
  verificationUri: string;
  cloudfrontDomain: string;
  cloudfrontKeyPairId: string;
  tableName: string;
  signingKeyId: string;
  vaultKeyId: string;
  /** Lifetime in seconds for RFC 8628 device activation codes. */
  deviceCodeTtlSec: number;
  /** Short-lived access JWT TTL in seconds. */
  accessTokenTtlSec: number;
  /** Rotating refresh token family TTL in seconds. */
  refreshTokenTtlSec: number;
  /** DynamoDB TTL in seconds for active playback stream concurrency leases. */
  leaseTtlSec: number;
  /** Lifetime in seconds for signed playback JWTs and CloudFront signed cookies. */
  playbackTokenTtlSec: number;
  /** Proactive refresh lead time in seconds subtracted from partner OAuth expiry. */
  oauthRefreshBufferSec: number;
  /** Hard attempt ceiling for background OAuth token refresh retries. */
  maxRefreshRetries: number;
  /** Optional explicit CORS origin allowlist injected from the deployment composition root. */
  corsAllowOrigins?: ReadonlyArray<string>;
}
