import {
  CONTRACT_VALIDATION_ERROR_CODES,
  type ContractErrorDescriptor,
  type ContractValidationErrorCode,
  type ValidationIssue,
} from '../types/index.ts';

/** Exhaustive coupled registry mapping every `ContractValidationErrorCode` to its HTTP status and default message. */
export const CONTRACT_VALIDATION_ERROR_REGISTRY: Readonly<
  Record<ContractValidationErrorCode, ContractErrorDescriptor>
> = Object.freeze({
  [CONTRACT_VALIDATION_ERROR_CODES.INVALID_CONTRACT_INPUT]: Object.freeze({
    httpStatus: 400,
    defaultMessage: 'Invalid contract input.',
  }),
  [CONTRACT_VALIDATION_ERROR_CODES.MISSING_SCHEMA_VERSION]: Object.freeze({
    httpStatus: 400,
    defaultMessage: 'Missing contract schemaVersion.',
  }),
  [CONTRACT_VALIDATION_ERROR_CODES.UNSUPPORTED_SCHEMA_VERSION]: Object.freeze({
    httpStatus: 400,
    defaultMessage: 'Unsupported contract schemaVersion.',
  }),
  [CONTRACT_VALIDATION_ERROR_CODES.UNKNOWN_CONTRACT]: Object.freeze({
    httpStatus: 404,
    defaultMessage: 'Unknown contract name.',
  }),
  [CONTRACT_VALIDATION_ERROR_CODES.SCHEMA_VALIDATION_FAILED]: Object.freeze({
    httpStatus: 422,
    defaultMessage: 'Contract schema validation failed.',
  }),
  [CONTRACT_VALIDATION_ERROR_CODES.MALFORMED_JSON]: Object.freeze({
    httpStatus: 400,
    defaultMessage: 'Malformed contract JSON payload.',
  }),
});

/** Options used to construct a ContractValidationError. */
export interface ContractValidationErrorOptions {
  readonly code: ContractValidationErrorCode;
  readonly contractName: string;
  readonly message?: string;
  readonly schemaVersion?: string;
  readonly hop?: string;
  readonly issues?: readonly ValidationIssue[];
}

/**
 * Typed error raised when an ingestion contract fails schema, version, or parse validation.
 */
export class ContractValidationError extends Error {
  readonly code: ContractValidationErrorCode;
  readonly statusCode: number;
  readonly contractName: string;
  readonly schemaVersion: string | undefined;
  readonly hop: string | undefined;
  readonly issues: readonly ValidationIssue[];

  constructor(options: ContractValidationErrorOptions) {
    const descriptor = CONTRACT_VALIDATION_ERROR_REGISTRY[options.code];
    super(options.message ?? descriptor.defaultMessage);
    this.name = 'ContractValidationError';

    this.code = options.code;
    this.statusCode = descriptor.httpStatus;
    this.contractName = options.contractName;
    this.schemaVersion = options.schemaVersion;
    this.hop = options.hop;
    this.issues = options.issues ?? [];
  }
}
