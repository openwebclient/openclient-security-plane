import type { IngestAcceptanceErrorCode } from '#contracts/index';
import type { IngestStage } from '#contracts/index';

/** Field-level validation issue for ingestion acceptance configuration or fixtures. */
export interface IngestAcceptanceValidationIssue {
  readonly path: string;
  readonly message: string;
}

/** Construction options for IngestAcceptanceError. */
export interface IngestAcceptanceErrorOptions {
  readonly code: IngestAcceptanceErrorCode;
  readonly message: string;
  readonly stage?: IngestStage;
  readonly retryable?: boolean;
  readonly issues?: readonly IngestAcceptanceValidationIssue[];
}

/** Typed error thrown when local ingestion acceptance validation or execution fails. */
export class IngestAcceptanceError extends Error {
  public readonly code: IngestAcceptanceErrorCode;
  public readonly stage: IngestStage;
  public readonly retryable: boolean;
  public readonly issues: readonly IngestAcceptanceValidationIssue[];

  public constructor(options: IngestAcceptanceErrorOptions) {
    super(options.message);
    this.name = 'IngestAcceptanceError';
    this.code = options.code;
    this.stage = options.stage ?? 'validation';
    this.retryable = options.retryable ?? false;
    this.issues = options.issues ?? [];
  }
}
