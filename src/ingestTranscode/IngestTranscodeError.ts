import type { IngestError, IngestStage } from '#contracts/index';
import {
  INGEST_TRANSCODE_SCHEMA_VERSION,
  TRANSCODE_ERROR_CODES,
  type TranscodeErrorCode,
} from './contracts.ts';

const ERROR_STATUS_MAP: Readonly<Record<TranscodeErrorCode, number>> = Object.freeze({
  [TRANSCODE_ERROR_CODES.INVALID_INPUT]: 400,
  [TRANSCODE_ERROR_CODES.UNSUPPORTED_FORMAT]: 415,
  [TRANSCODE_ERROR_CODES.ASSET_NOT_FOUND]: 404,
  [TRANSCODE_ERROR_CODES.ASSET_NOT_READY]: 409,
  [TRANSCODE_ERROR_CODES.DRM_CONFIG_INVALID]: 422,
  [TRANSCODE_ERROR_CODES.NO_ELIGIBLE_RUNGS]: 422,
  [TRANSCODE_ERROR_CODES.PERSISTENCE_FAILED]: 500,
});

/** Construction options for `IngestTranscodeError`. */
export interface IngestTranscodeErrorOptions {
  readonly code: TranscodeErrorCode;
  readonly message: string;
  readonly stage?: IngestStage;
  readonly retryable?: boolean;
  readonly ingestError?: IngestError;
}

/** Builds a schema-valid `IngestError` envelope for transcode/package failures and DLQ routing. */
export function buildTranscodeIngestError(params: {
  readonly errorId: string;
  readonly code: TranscodeErrorCode;
  readonly message: string;
  readonly occurredAt: string;
  readonly stage?: IngestStage;
  readonly assetId?: string;
  readonly jobId?: string;
  readonly correlationId?: string;
  readonly retryable?: boolean;
}): IngestError {
  return {
    schemaVersion: INGEST_TRANSCODE_SCHEMA_VERSION,
    errorId: params.errorId,
    stage: params.stage ?? 'transcode',
    code: params.code,
    message: params.message,
    retryable: params.retryable ?? false,
    occurredAt: params.occurredAt,
    ...(params.assetId !== undefined ? { assetId: params.assetId } : {}),
    ...(params.jobId !== undefined ? { jobId: params.jobId } : {}),
    ...(params.correlationId !== undefined ? { correlationId: params.correlationId } : {}),
  };
}

/** Typed fail-closed error emitted by transcode and packaging fan-out. */
export class IngestTranscodeError extends Error {
  public readonly code: TranscodeErrorCode;
  public readonly statusCode: number;
  public readonly stage: IngestStage;
  public readonly retryable: boolean;
  public readonly ingestError?: IngestError;

  public constructor(options: IngestTranscodeErrorOptions) {
    super(options.message);
    this.name = 'IngestTranscodeError';
    this.code = options.code;
    this.statusCode = ERROR_STATUS_MAP[options.code];
    this.stage = options.stage ?? 'transcode';
    this.retryable = options.retryable ?? false;

    if (options.ingestError !== undefined) {
      this.ingestError = options.ingestError;
    }
  }
}
