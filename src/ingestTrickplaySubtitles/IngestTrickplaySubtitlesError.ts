import type { IngestError, IngestStage } from '#contracts/index';
import {
  INGEST_TRICKPLAY_SUBTITLES_SCHEMA_VERSION,
  TRICKPLAY_SUBTITLE_ERROR_CODES,
  type TrickplaySubtitleErrorCode,
} from './contracts.ts';

const ERROR_STATUS_MAP: Readonly<Record<TrickplaySubtitleErrorCode, number>> = Object.freeze({
  [TRICKPLAY_SUBTITLE_ERROR_CODES.INVALID_INPUT]: 400,
  [TRICKPLAY_SUBTITLE_ERROR_CODES.ASSET_NOT_FOUND]: 404,
  [TRICKPLAY_SUBTITLE_ERROR_CODES.ASSET_NOT_READY]: 409,
  [TRICKPLAY_SUBTITLE_ERROR_CODES.UNSUPPORTED_SUBTITLE_FORMAT]: 415,
  [TRICKPLAY_SUBTITLE_ERROR_CODES.MALFORMED_SUBTITLE]: 422,
  [TRICKPLAY_SUBTITLE_ERROR_CODES.INVALID_LANGUAGE_TAG]: 422,
  [TRICKPLAY_SUBTITLE_ERROR_CODES.TRICKPLAY_CONFIG_INVALID]: 422,
  [TRICKPLAY_SUBTITLE_ERROR_CODES.PERSISTENCE_FAILED]: 500,
});

/** Construction options for `IngestTrickplaySubtitlesError`. */
export interface IngestTrickplaySubtitlesErrorOptions {
  readonly code: TrickplaySubtitleErrorCode;
  readonly message: string;
  readonly stage?: IngestStage;
  readonly retryable?: boolean;
  readonly ingestError?: IngestError;
}

/** Builds a schema-valid `IngestError` envelope for trickplay/subtitle failures and DLQ routing. */
export function buildTrickplayIngestError(params: {
  readonly errorId: string;
  readonly code: TrickplaySubtitleErrorCode;
  readonly message: string;
  readonly occurredAt: string;
  readonly stage?: IngestStage;
  readonly assetId?: string;
  readonly jobId?: string;
  readonly correlationId?: string;
  readonly retryable?: boolean;
}): IngestError {
  return {
    schemaVersion: INGEST_TRICKPLAY_SUBTITLES_SCHEMA_VERSION,
    errorId: params.errorId,
    stage: params.stage ?? 'package',
    code: params.code,
    message: params.message,
    retryable: params.retryable ?? false,
    occurredAt: params.occurredAt,
    ...(params.assetId !== undefined ? { assetId: params.assetId } : {}),
    ...(params.jobId !== undefined ? { jobId: params.jobId } : {}),
    ...(params.correlationId !== undefined ? { correlationId: params.correlationId } : {}),
  };
}

/** Typed fail-closed error emitted by trickplay and subtitle ingestion workers. */
export class IngestTrickplaySubtitlesError extends Error {
  public readonly code: TrickplaySubtitleErrorCode;
  public readonly statusCode: number;
  public readonly stage: IngestStage;
  public readonly retryable: boolean;
  public readonly ingestError?: IngestError;

  public constructor(options: IngestTrickplaySubtitlesErrorOptions) {
    super(options.message);
    this.name = 'IngestTrickplaySubtitlesError';
    this.code = options.code;
    this.statusCode = ERROR_STATUS_MAP[options.code];
    this.stage = options.stage ?? 'package';
    this.retryable = options.retryable ?? false;

    if (options.ingestError !== undefined) {
      this.ingestError = options.ingestError;
    }
  }
}
