import { SECURITY_PLANE_CONFIG_DEFAULTS } from '#src/constants/configDefaults';
import type { SecurityPlaneConfig } from '#src/types/config';

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;

  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Reads required `SecurityPlaneConfig` values from an explicit AWS Lambda environment map.
 */
export function loadConfigFromEnv(
  env: Readonly<Record<string, string | undefined>>,
): SecurityPlaneConfig {
  const stage = env['STAGE'] ?? SECURITY_PLANE_CONFIG_DEFAULTS.stage;
  const rawOrigins = env['CORS_ALLOW_ORIGINS'];
  const corsAllowOrigins = rawOrigins
    ? rawOrigins.split(',').map((o) => o.trim()).filter(Boolean)
    : undefined;

  return {
    stage,
    issuer: env['ISSUER'] ?? `https://auth.${stage}.openclient.local`,
    audience: env['AUDIENCE'] ?? SECURITY_PLANE_CONFIG_DEFAULTS.audience,
    verificationUri: env['VERIFICATION_URI'] ?? `https://app.${stage}.openclient.local/activate`,
    cloudfrontDomain: env['CLOUDFRONT_DOMAIN'] ?? `media.${stage}.openclient.local`,
    cloudfrontKeyPairId: env['CLOUDFRONT_KEY_PAIR_ID'] ?? SECURITY_PLANE_CONFIG_DEFAULTS.cloudfrontKeyPairId,
    tableName: env['TABLE_NAME'] ?? `security-plane-${stage}`,
    signingKeyId: env['SIGNING_KEY_ID'] ?? SECURITY_PLANE_CONFIG_DEFAULTS.signingKeyId,
    vaultKeyId: env['VAULT_KEY_ID'] ?? SECURITY_PLANE_CONFIG_DEFAULTS.vaultKeyId,
    deviceCodeTtlSec: parsePositiveInt(env['DEVICE_CODE_TTL_SEC'], SECURITY_PLANE_CONFIG_DEFAULTS.deviceCodeTtlSec),
    accessTokenTtlSec: parsePositiveInt(env['ACCESS_TOKEN_TTL_SEC'], SECURITY_PLANE_CONFIG_DEFAULTS.accessTokenTtlSec),
    refreshTokenTtlSec: parsePositiveInt(env['REFRESH_TOKEN_TTL_SEC'], SECURITY_PLANE_CONFIG_DEFAULTS.refreshTokenTtlSec),
    leaseTtlSec: parsePositiveInt(env['LEASE_TTL_SEC'], SECURITY_PLANE_CONFIG_DEFAULTS.leaseTtlSec),
    playbackTokenTtlSec: parsePositiveInt(env['PLAYBACK_TOKEN_TTL_SEC'], SECURITY_PLANE_CONFIG_DEFAULTS.playbackTokenTtlSec),
    oauthRefreshBufferSec: parsePositiveInt(env['OAUTH_REFRESH_BUFFER_SEC'], SECURITY_PLANE_CONFIG_DEFAULTS.oauthRefreshBufferSec),
    maxRefreshRetries: parsePositiveInt(env['MAX_REFRESH_RETRIES'], SECURITY_PLANE_CONFIG_DEFAULTS.maxRefreshRetries),
    ...(corsAllowOrigins && corsAllowOrigins.length > 0 ? { corsAllowOrigins } : {}),
  };
}
