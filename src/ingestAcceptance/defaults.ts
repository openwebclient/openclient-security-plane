import {
  INGEST_ACCEPTANCE_ERROR_CODES,
  INGEST_ACCEPTANCE_SCHEMA_VERSION,
  type IngestAcceptanceConfig,
} from '#contracts/index';
import { IngestAcceptanceError } from './IngestAcceptanceError.ts';
import {
  assertHttpUrl,
  assertNonEmptyString,
  assertNonNegativeInteger,
  assertPositiveNumber,
  parseEnvBoolean,
  parseEnvNumber,
} from './configValidation.ts';

/**
 * Default configuration for the local ingestion acceptance harness (issue #62).
 * Targets local MinIO + LocalStack + ffmpeg worker with <3x realtime on a 10-min 1080p asset.
 */
export const DEFAULT_INGEST_ACCEPTANCE_CONFIG: Readonly<IngestAcceptanceConfig> =
  /*#__PURE__*/ Object.freeze({
    schemaVersion: INGEST_ACCEPTANCE_SCHEMA_VERSION,
    minIoEndpoint: 'http://127.0.0.1:9000',
    localStackEndpoint: 'http://127.0.0.1:4566',
    sourceBucket: 'ingest-source',
    packagedBucket: 'ingest-packaged',
    queueName: 'ingest-jobs',
    dlqName: 'ingest-jobs-dlq',
    maxRealtimeMultiplier: 3,
    referenceAssetDurationMs: 600_000,
    maxStageRetries: 2,
    strictGoldenComparison: true,
  } as const);

/**
 * Resolves local ingestion acceptance configuration with explicit precedence:
 * `overrides` > allowlisted `INGEST_ACCEPTANCE_*` env vars > `DEFAULT_INGEST_ACCEPTANCE_CONFIG`.
 */
export function resolveIngestAcceptanceConfig(
  overrides: Partial<IngestAcceptanceConfig> = {},
  env: Readonly<Record<string, string | undefined>> = {},
): IngestAcceptanceConfig {
  const minIoEndpoint = assertHttpUrl(
    overrides.minIoEndpoint
      ?? env['INGEST_ACCEPTANCE_MINIO_ENDPOINT']
      ?? DEFAULT_INGEST_ACCEPTANCE_CONFIG.minIoEndpoint,
    'minIoEndpoint',
  );
  const localStackEndpoint = assertHttpUrl(
    overrides.localStackEndpoint
      ?? env['INGEST_ACCEPTANCE_LOCALSTACK_ENDPOINT']
      ?? DEFAULT_INGEST_ACCEPTANCE_CONFIG.localStackEndpoint,
    'localStackEndpoint',
  );

  const sourceBucket = assertNonEmptyString(
    overrides.sourceBucket
      ?? env['INGEST_ACCEPTANCE_SOURCE_BUCKET']
      ?? DEFAULT_INGEST_ACCEPTANCE_CONFIG.sourceBucket,
    'sourceBucket',
  );
  const packagedBucket = assertNonEmptyString(
    overrides.packagedBucket
      ?? env['INGEST_ACCEPTANCE_PACKAGED_BUCKET']
      ?? DEFAULT_INGEST_ACCEPTANCE_CONFIG.packagedBucket,
    'packagedBucket',
  );

  const queueName = assertNonEmptyString(
    overrides.queueName
      ?? env['INGEST_ACCEPTANCE_QUEUE_NAME']
      ?? DEFAULT_INGEST_ACCEPTANCE_CONFIG.queueName,
    'queueName',
  );
  const dlqName = assertNonEmptyString(
    overrides.dlqName
      ?? env['INGEST_ACCEPTANCE_DLQ_NAME']
      ?? DEFAULT_INGEST_ACCEPTANCE_CONFIG.dlqName,
    'dlqName',
  );

  const maxRealtimeMultiplier =
    overrides.maxRealtimeMultiplier
    ?? parseEnvNumber(env['INGEST_ACCEPTANCE_MAX_REALTIME_MULTIPLIER'], 'INGEST_ACCEPTANCE_MAX_REALTIME_MULTIPLIER')
    ?? DEFAULT_INGEST_ACCEPTANCE_CONFIG.maxRealtimeMultiplier;
  const referenceAssetDurationMs =
    overrides.referenceAssetDurationMs
    ?? parseEnvNumber(env['INGEST_ACCEPTANCE_ASSET_DURATION_MS'], 'INGEST_ACCEPTANCE_ASSET_DURATION_MS')
    ?? DEFAULT_INGEST_ACCEPTANCE_CONFIG.referenceAssetDurationMs;

  const maxStageRetries =
    overrides.maxStageRetries
    ?? parseEnvNumber(env['INGEST_ACCEPTANCE_MAX_STAGE_RETRIES'], 'INGEST_ACCEPTANCE_MAX_STAGE_RETRIES')
    ?? DEFAULT_INGEST_ACCEPTANCE_CONFIG.maxStageRetries;
  const strictGoldenComparison =
    overrides.strictGoldenComparison
    ?? parseEnvBoolean(env['INGEST_ACCEPTANCE_STRICT_GOLDEN'], 'INGEST_ACCEPTANCE_STRICT_GOLDEN')
    ?? DEFAULT_INGEST_ACCEPTANCE_CONFIG.strictGoldenComparison;

  assertPositiveNumber(maxRealtimeMultiplier, 'maxRealtimeMultiplier');
  assertPositiveNumber(referenceAssetDurationMs, 'referenceAssetDurationMs');
  if (!Number.isInteger(referenceAssetDurationMs)) {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
      message: 'Ingest acceptance config "referenceAssetDurationMs" must be an integer.',
      issues: [{ path: 'referenceAssetDurationMs', message: 'Must be an integer' }],
    });
  }
  assertNonNegativeInteger(maxStageRetries, 'maxStageRetries');

  return {
    schemaVersion: overrides.schemaVersion ?? DEFAULT_INGEST_ACCEPTANCE_CONFIG.schemaVersion,
    minIoEndpoint,
    localStackEndpoint,
    sourceBucket,
    packagedBucket,
    queueName,
    dlqName,
    maxRealtimeMultiplier,
    referenceAssetDurationMs,
    maxStageRetries,
    strictGoldenComparison,
  };
}
