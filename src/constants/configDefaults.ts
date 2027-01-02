/**
 * Canonical `src/` runtime configuration defaults (RFC-004 §4.3 composition-root defaults).
 */
export const SECURITY_PLANE_CONFIG_DEFAULTS = Object.freeze({
  stage: 'dev',
  audience: 'openclient-media',
  cloudfrontKeyPairId: 'KOPENCLIENTDEV',
  signingKeyId: 'alias/openclient-jwt-signing',
  vaultKeyId: 'alias/openclient-oauth-vault',
  deviceCodeTtlSec: 600,
  accessTokenTtlSec: 900,
  refreshTokenTtlSec: 2_592_000,
  leaseTtlSec: 90,
  playbackTokenTtlSec: 300,
  oauthRefreshBufferSec: 1800,
  maxRefreshRetries: 5,
  corsMaxAgeSec: 600,
} as const);
