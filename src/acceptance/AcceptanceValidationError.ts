import type { AcceptanceErrorCode } from './types.ts';

/** Structured validation issue describing a failed policy or schema field. */
export interface AcceptanceValidationIssue {
  readonly path: string;
  readonly message: string;
}

/** Construction options for `AcceptanceValidationError`. */
export interface AcceptanceValidationErrorOptions {
  readonly code: AcceptanceErrorCode;
  readonly message: string;
  readonly issues?: ReadonlyArray<AcceptanceValidationIssue>;
}

/**
 * Typed error raised when service acceptance configuration, schemas, or verification floors fail.
 */
export class AcceptanceValidationError extends Error {
  readonly code: AcceptanceErrorCode;
  readonly issues: ReadonlyArray<AcceptanceValidationIssue>;

  constructor(options: AcceptanceValidationErrorOptions) {
    super(options.message);
    this.name = 'AcceptanceValidationError';
    this.code = options.code;
    this.issues = options.issues ? [...options.issues] : [];
  }
}
