import {
  INGEST_PROBE_ERROR_CODES,
  INGEST_PROBE_SCHEMA_VERSION,
  type IngestError,
  type IngestProbeErrorCode,
  type IngestProbePolicyViolation,
  type IngestStage,
} from '#contracts/index';

const ERROR_STATUS_MAP: Readonly<Record<IngestProbeErrorCode, number>> = Object.freeze({
  [INGEST_PROBE_ERROR_CODES.INVALID_INPUT]: 400,
  [INGEST_PROBE_ERROR_CODES.MALFORMED_FFPROBE]: 400,
  [INGEST_PROBE_ERROR_CODES.ASSET_NOT_FOUND]: 404,
  [INGEST_PROBE_ERROR_CODES.ASSET_NOT_READY]: 409,
  [INGEST_PROBE_ERROR_CODES.UNSUPPORTED_CONTAINER]: 415,
  [INGEST_PROBE_ERROR_CODES.UNSUPPORTED_CODEC]: 422,
  [INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION]: 422,
  [INGEST_PROBE_ERROR_CODES.CORRUPT_MEDIA]: 422,
});

/** Construction options for `IngestProbeError`. */
export interface IngestProbeErrorOptions {
  readonly code: IngestProbeErrorCode;
  readonly message: string;
  readonly stage?: IngestStage;
  readonly retryable?: boolean;
  readonly ingestError?: IngestError;
  readonly violations?: ReadonlyArray<IngestProbePolicyViolation>;
}

/** Builds a schema-valid `IngestError` envelope for probe/policy failures and DLQ routing. */
export function buildProbeIngestError(params: {
  readonly errorId: string;
  readonly code: IngestProbeErrorCode;
  readonly message: string;
  readonly occurredAt: string;
  readonly stage?: IngestStage;
  readonly assetId?: string;
  readonly correlationId?: string;
  readonly retryable?: boolean;
}): IngestError {
  return {
    schemaVersion: INGEST_PROBE_SCHEMA_VERSION,
    errorId: params.errorId,
    stage: params.stage ?? 'probe',
    code: params.code,
    message: params.message,
    retryable: params.retryable ?? false,
    occurredAt: params.occurredAt,
    ...(params.assetId !== undefined ? { assetId: params.assetId } : {}),
    ...(params.correlationId !== undefined ? { correlationId: params.correlationId } : {}),
  };
}

/** Typed fail-closed error emitted by media probe extraction and policy validation. */
export class IngestProbeError extends Error {
  public readonly code: IngestProbeErrorCode;
  public readonly statusCode: number;
  public readonly stage: IngestStage;
  public readonly retryable: boolean;
  public readonly ingestError?: IngestError;
  public readonly violations?: ReadonlyArray<IngestProbePolicyViolation>;

  public constructor(options: IngestProbeErrorOptions) {
    super(options.message);
    this.name = 'IngestProbeError';
    this.code = options.code;
    this.statusCode = ERROR_STATUS_MAP[options.code];

    this.stage = options.stage ?? 'probe';
    this.retryable = options.retryable ?? false;
    if (options.ingestError !== undefined) {
      this.ingestError = options.ingestError;
    }
    if (options.violations !== undefined) {
      this.violations = options.violations;
    }
  }
}
