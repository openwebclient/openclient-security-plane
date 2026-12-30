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
  const stage = env['STAGE'] ?? 'dev';
  const rawOrigins = env['CORS_ALLOW_ORIGINS'];
  const corsAllowOrigins = rawOrigins
    ? rawOrigins.split(',').map((o) => o.trim()).filter(Boolean)
    : undefined;

  return {
    stage,
    issuer: env['ISSUER'] ?? `https://auth.${stage}.openclient.local`,
    audience: env['AUDIENCE'] ?? 'openclient-media',
    verificationUri: env['VERIFICATION_URI'] ?? `https://app.${stage}.openclient.local/activate`,
    cloudfrontDomain: env['CLOUDFRONT_DOMAIN'] ?? `media.${stage}.openclient.local`,
    cloudfrontKeyPairId: env['CLOUDFRONT_KEY_PAIR_ID'] ?? 'KOPENCLIENTDEV',
    tableName: env['TABLE_NAME'] ?? `security-plane-${stage}`,
    signingKeyId: env['SIGNING_KEY_ID'] ?? 'alias/openclient-jwt-signing',
    vaultKeyId: env['VAULT_KEY_ID'] ?? 'alias/openclient-oauth-vault',
    deviceCodeTtlSec: parsePositiveInt(env['DEVICE_CODE_TTL_SEC'], 600),
    accessTokenTtlSec: parsePositiveInt(env['ACCESS_TOKEN_TTL_SEC'], 900),
    refreshTokenTtlSec: parsePositiveInt(env['REFRESH_TOKEN_TTL_SEC'], 2_592_000),
    leaseTtlSec: parsePositiveInt(env['LEASE_TTL_SEC'], 90),
    playbackTokenTtlSec: parsePositiveInt(env['PLAYBACK_TOKEN_TTL_SEC'], 300),
    oauthRefreshBufferSec: parsePositiveInt(env['OAUTH_REFRESH_BUFFER_SEC'], 1800),
    maxRefreshRetries: parsePositiveInt(env['MAX_REFRESH_RETRIES'], 5),
    ...(corsAllowOrigins && corsAllowOrigins.length > 0 ? { corsAllowOrigins } : {}),
  };
}
