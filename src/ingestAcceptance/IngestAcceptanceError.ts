import {
  INGEST_ACCEPTANCE_ERROR_CODES,
  type ContractErrorDescriptor,
  type IngestAcceptanceErrorCode,
  type IngestStage,
} from '#contracts/index';

/** Exhaustive coupled registry mapping every `IngestAcceptanceErrorCode` to its HTTP status and default message. */
export const INGEST_ACCEPTANCE_ERROR_REGISTRY: Readonly<
  Record<IngestAcceptanceErrorCode, ContractErrorDescriptor>
> = Object.freeze({
  [INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG]: Object.freeze({
    httpStatus: 400,
    defaultMessage: 'Invalid ingest acceptance configuration.',
  }),
  [INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID]: Object.freeze({
    httpStatus: 422,
    defaultMessage: 'Ingest acceptance corpus fixture is invalid.',
  }),
  [INGEST_ACCEPTANCE_ERROR_CODES.GOLDEN_FILE_MISMATCH]: Object.freeze({
    httpStatus: 422,
    defaultMessage: 'Ingest acceptance golden-file checksum mismatch.',
  }),
  [INGEST_ACCEPTANCE_ERROR_CODES.IDEMPOTENCY_VIOLATION]: Object.freeze({
    httpStatus: 409,
    defaultMessage: 'Ingest acceptance idempotency check violated.',
  }),
  [INGEST_ACCEPTANCE_ERROR_CODES.DLQ_RECOVERY_FAILED]: Object.freeze({
    httpStatus: 500,
    defaultMessage: 'Ingest acceptance DLQ recovery failed.',
  }),
  [INGEST_ACCEPTANCE_ERROR_CODES.PERFORMANCE_BUDGET_EXCEEDED]: Object.freeze({
    httpStatus: 422,
    defaultMessage: 'Ingest acceptance performance budget exceeded.',
  }),
  [INGEST_ACCEPTANCE_ERROR_CODES.STAGE_FAILURE_INJECTED]: Object.freeze({
    httpStatus: 500,
    defaultMessage: 'Ingest acceptance stage failure injected.',
  }),
});

/** Field-level validation issue for ingestion acceptance configuration or fixtures. */
export interface IngestAcceptanceValidationIssue {
  readonly path: string;
  readonly message: string;
}

/** Construction options for IngestAcceptanceError. */
export interface IngestAcceptanceErrorOptions {
  readonly code: IngestAcceptanceErrorCode;
  readonly message?: string;
  readonly stage?: IngestStage;
  readonly retryable?: boolean;
  readonly issues?: readonly IngestAcceptanceValidationIssue[];
}

/** Typed error thrown when local ingestion acceptance validation or execution fails. */
export class IngestAcceptanceError extends Error {
  public readonly code: IngestAcceptanceErrorCode;
  public readonly statusCode: number;
  public readonly stage: IngestStage;
  public readonly retryable: boolean;
  public readonly issues: readonly IngestAcceptanceValidationIssue[];

  public constructor(options: IngestAcceptanceErrorOptions) {
    const descriptor = INGEST_ACCEPTANCE_ERROR_REGISTRY[options.code];
    super(options.message ?? descriptor.defaultMessage);
    this.name = 'IngestAcceptanceError';

    this.code = options.code;
    this.statusCode = descriptor.httpStatus;
    this.stage = options.stage ?? 'validation';
    this.retryable = options.retryable ?? false;
    this.issues = options.issues ?? [];
  }
}
