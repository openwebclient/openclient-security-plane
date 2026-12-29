import type { ContractValidationErrorCode, ValidationIssue } from '../types/index.ts';

/** Options used to construct a ContractValidationError. */
export interface ContractValidationErrorOptions {
  readonly code: ContractValidationErrorCode;
  readonly contractName: string;
  readonly message: string;
  readonly schemaVersion?: string;
  readonly hop?: string;
  readonly issues?: readonly ValidationIssue[];
}

/**
 * Typed error raised when an ingestion contract fails schema, version, or parse validation.
 */
export class ContractValidationError extends Error {
  readonly code: ContractValidationErrorCode;
  readonly contractName: string;
  readonly schemaVersion: string | undefined;
  readonly hop: string | undefined;
  readonly issues: readonly ValidationIssue[];

  constructor(options: ContractValidationErrorOptions) {
    super(options.message);
    this.name = 'ContractValidationError';

    this.code = options.code;
    this.contractName = options.contractName;
    this.schemaVersion = options.schemaVersion;
    this.hop = options.hop;
    this.issues = options.issues ?? [];
  }
}
