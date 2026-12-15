/**
 * Domain error carrying an HTTP status, machine-readable error code, and safe client type.
 */
export class SecurityDomainError extends Error {
  readonly statusCode: number;
  readonly errorCode: string;
  readonly errorType: string;

  constructor(errorType: string, errorCode: string, message: string, statusCode: number) {
    super(message);
    this.name = 'SecurityDomainError';
    this.errorType = errorType;
    this.errorCode = errorCode;
    this.statusCode = statusCode;
  }
}
