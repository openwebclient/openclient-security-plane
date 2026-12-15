/**
 * Upstream partner OAuth client failure carrying HTTP status and provider error code.
 */
export class UpstreamOAuthError extends Error {
  readonly statusCode: number;
  readonly providerCode: string;

  constructor(statusCode: number, providerCode: string, message: string) {
    super(message);
    this.name = 'UpstreamOAuthError';
    this.statusCode = statusCode;
    this.providerCode = providerCode;
  }
}
