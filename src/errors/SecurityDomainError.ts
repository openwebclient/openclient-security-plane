/**
 * Domain error carrying an HTTP status, machine-readable error code, and safe client type.
 */
export class SecurityDomainError extends Error {
  readonly statusCode: number;
  readonly errorCode: string;
  readonly errorType: string;
  readonly retryAfterSeconds?: number | undefined;

  constructor(
    errorType: string,
    errorCode: string,
    message: string,
    statusCode: number,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'SecurityDomainError';
    this.errorType = errorType;
    this.errorCode = errorCode;
    this.statusCode = statusCode;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
