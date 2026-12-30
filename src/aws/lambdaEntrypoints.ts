import type { TtlRefreshBatchResult } from '#src/controllers/streamEvents/ttlRefreshController';
import { createOttEdgeLambdaHandler } from '#src/ott/ottLocalServer';
import { createServices } from '#src/services/index';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { SecurityPlaneServices } from '#src/types/dependencies';
import {
  createHttpApiLambdaHandler,
  createSnsRefreshLambdaHandler,
  type ApiGatewayHttpV2Event,
  type ApiGatewayHttpV2Result,
  type SnsLambdaEvent,
} from './awsLambdaAdapter.ts';
import { createAwsSdkDynamoStore } from './awsSdkDynamoStore.ts';
import { createAwsSdkKmsProvider } from './awsSdkKmsProvider.ts';
import { createLiveAwsDynamoTransport, createLiveAwsKmsTransport } from './awsSdkRuntimeTransports.ts';

let cachedServicesPromise: Promise<SecurityPlaneServices> | null = null;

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

/**
 * Initializes and memoizes warm-start `SecurityPlaneServices` inside an AWS Lambda container.
 */
export async function getLambdaServices(
  env: Readonly<Record<string, string | undefined>>,
): Promise<SecurityPlaneServices> {
  if (cachedServicesPromise) return cachedServicesPromise;

  cachedServicesPromise = (async function _initLambdaServices(): Promise<SecurityPlaneServices> {
    const config = loadConfigFromEnv(env);
    if (env['USE_LOCAL_PROVIDERS'] === 'true') {
      return createServices(config);
    }

    const region = env['AWS_REGION'];
    const [dynamoTransport, kmsTransport] = await Promise.all([
      createLiveAwsDynamoTransport(region),
      createLiveAwsKmsTransport(region),
    ]);

    return createServices(config, {
      store: createAwsSdkDynamoStore({ tableName: config.tableName, transport: dynamoTransport }),
      crypto: createAwsSdkKmsProvider({
        signingKeyId: config.signingKeyId,
        vaultKeyId: config.vaultKeyId,
        transport: kmsTransport,
      }),
      onOpsMetricLog: (line) => console.log(line),
    });
  })();

  return cachedServicesPromise;
}

/**
 * Resets the memoized Lambda service container (used by unit tests).
 */
export function resetLambdaServicesCache(): void {
  cachedServicesPromise = null;
}

/** AWS Lambda entrypoint for RFC 8628 device auth, JWKS, and OAuth 2.1 refresh rotation. */
export async function deviceAuthHandler(event: ApiGatewayHttpV2Event): Promise<ApiGatewayHttpV2Result> {
  const services = await getLambdaServices(process.env);

  return createHttpApiLambdaHandler(services)(event);
}

/** AWS Lambda entrypoint for playback entitlement authorization and concurrency leases. */
export async function playbackLeaseHandler(event: ApiGatewayHttpV2Event): Promise<ApiGatewayHttpV2Result> {
  const services = await getLambdaServices(process.env);

  return createHttpApiLambdaHandler(services)(event);
}

/** AWS Lambda entrypoint for encrypted third-party OAuth vault writes and status reads. */
export async function oauthVaultHandler(event: ApiGatewayHttpV2Event): Promise<ApiGatewayHttpV2Result> {
  const services = await getLambdaServices(process.env);

  return createHttpApiLambdaHandler(services)(event);
}

/** AWS Lambda entrypoint for SNS-triggered proactive third-party OAuth refresh batches. */
export async function oauthRefreshWorkerHandler(event: SnsLambdaEvent): Promise<TtlRefreshBatchResult> {
  const services = await getLambdaServices(process.env);

  return createSnsRefreshLambdaHandler(services)(event);
}

/** AWS Lambda entrypoint for thin DynamoDB-backed Streaming OTT auth, profile, catalog, watchlist, and playback endpoints. */
export async function ottEdgeHandler(event: ApiGatewayHttpV2Event): Promise<ApiGatewayHttpV2Result> {
  const services = await getLambdaServices(process.env);

  return createOttEdgeLambdaHandler(services)(event);
}

/** AWS Lambda entrypoint for zero-cost CloudWatch EMF operational signals ingestion and rollups. */
export async function opsSignalsHandler(event: ApiGatewayHttpV2Event): Promise<ApiGatewayHttpV2Result> {
  const services = await getLambdaServices(process.env);

  return createHttpApiLambdaHandler(services)(event);
}

/** AWS Lambda entrypoint for schema-validated feature flags, remote config, and KMS-signed bundle evaluation. */
export async function featureFlagsHandler(event: ApiGatewayHttpV2Event): Promise<ApiGatewayHttpV2Result> {
  const services = await getLambdaServices(process.env);

  return createHttpApiLambdaHandler(services)(event);
}

/** AWS Lambda entrypoint for multi-profile CRUD, parental-ratings PIN, and cross-device preference sync. */
export async function profilePrefsHandler(event: ApiGatewayHttpV2Event): Promise<ApiGatewayHttpV2Result> {
  const services = await getLambdaServices(process.env);

  return createHttpApiLambdaHandler(services)(event);
}
