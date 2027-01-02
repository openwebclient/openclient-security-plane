import type { ErrorDescriptor } from '#src/errors/SecurityDomainError';
import { ACCEPTANCE_ERROR_CODES, type AcceptanceErrorCode } from './types.ts';

/** Exhaustive coupled registry mapping every `AcceptanceErrorCode` to its HTTP status and default message. */
export const ACCEPTANCE_ERROR_REGISTRY: Readonly<Record<AcceptanceErrorCode, ErrorDescriptor>> =
  Object.freeze({
    [ACCEPTANCE_ERROR_CODES.INVALID_ACCEPTANCE_CONFIG]: Object.freeze({
      httpStatus: 400,
      defaultMessage: 'Invalid service acceptance configuration.',
    }),
    [ACCEPTANCE_ERROR_CODES.ACCEPTANCE_THRESHOLD_VIOLATED]: Object.freeze({
      httpStatus: 422,
      defaultMessage: 'Service acceptance threshold violated.',
    }),
    [ACCEPTANCE_ERROR_CODES.OPENAPI_CONTRACT_DRIFT]: Object.freeze({
      httpStatus: 422,
      defaultMessage: 'OpenAPI contract drift detected.',
    }),
    [ACCEPTANCE_ERROR_CODES.IAM_POLICY_VIOLATION]: Object.freeze({
      httpStatus: 403,
      defaultMessage: 'IAM least-privilege policy violation.',
    }),
    [ACCEPTANCE_ERROR_CODES.LOAD_BUDGET_EXCEEDED]: Object.freeze({
      httpStatus: 422,
      defaultMessage: 'Service acceptance load budget exceeded.',
    }),
  });

/** Structured validation issue describing a failed policy or schema field. */
export interface AcceptanceValidationIssue {
  readonly path: string;
  readonly message: string;
}

/** Construction options for `AcceptanceValidationError`. */
export interface AcceptanceValidationErrorOptions {
  readonly code: AcceptanceErrorCode;
  readonly message?: string;
  readonly issues?: ReadonlyArray<AcceptanceValidationIssue>;
}

/**
 * Typed error raised when service acceptance configuration, schemas, or verification floors fail.
 */
export class AcceptanceValidationError extends Error {
  readonly code: AcceptanceErrorCode;
  readonly statusCode: number;
  readonly issues: ReadonlyArray<AcceptanceValidationIssue>;

  constructor(options: AcceptanceValidationErrorOptions) {
    const descriptor = ACCEPTANCE_ERROR_REGISTRY[options.code];
    super(options.message ?? descriptor.defaultMessage);
    this.name = 'AcceptanceValidationError';
    this.code = options.code;
    this.statusCode = descriptor.httpStatus;
    this.issues = options.issues ? [...options.issues] : [];
  }
}
