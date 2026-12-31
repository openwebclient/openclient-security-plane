import {
  INGEST_INTAKE_ERROR_CODES,
  type IngestIntakeErrorCode,
  type IngestStage,
} from '#contracts/index';

const ERROR_STATUS_MAP: Readonly<Record<IngestIntakeErrorCode, number>> = Object.freeze({
  [INGEST_INTAKE_ERROR_CODES.INVALID_INPUT]: 400,
  [INGEST_INTAKE_ERROR_CODES.INVALID_CHECKSUM]: 400,
  [INGEST_INTAKE_ERROR_CODES.ASSET_NOT_FOUND]: 404,
  [INGEST_INTAKE_ERROR_CODES.IDEMPOTENCY_CONFLICT]: 409,
  [INGEST_INTAKE_ERROR_CODES.IMMUTABLE_KEY_VIOLATION]: 409,
  [INGEST_INTAKE_ERROR_CODES.PRESIGN_EXPIRED]: 410,
  [INGEST_INTAKE_ERROR_CODES.FILE_TOO_LARGE]: 413,
  [INGEST_INTAKE_ERROR_CODES.UNSUPPORTED_CONTENT_TYPE]: 415,
  [INGEST_INTAKE_ERROR_CODES.MALWARE_OR_TYPE_REJECTED]: 422,
});

/** Construction options for `IngestIntakeError`. */
export interface IngestIntakeErrorOptions {
  readonly code: IngestIntakeErrorCode;
  readonly message: string;
  readonly stage?: IngestStage;
  readonly retryable?: boolean;
}

/** Typed fail-closed error emitted by ingestion intake validation and upload verification. */
export class IngestIntakeError extends Error {
  public readonly code: IngestIntakeErrorCode;
  public readonly statusCode: number;
  public readonly stage: IngestStage;
  public readonly retryable: boolean;

  public constructor(options: IngestIntakeErrorOptions) {
    super(options.message);
    this.name = 'IngestIntakeError';
    this.code = options.code;
    this.statusCode = ERROR_STATUS_MAP[options.code];
    this.stage = options.stage ?? 'upload';
    this.retryable = options.retryable ?? false;
  }
}
