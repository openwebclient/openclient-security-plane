import type { ApiResponseEnvelope, HttpResponse } from '#src/types/event';

/**
 * Default zero-trust security response headers attached to every control-plane response.
 */
export const DEFAULT_SECURITY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  pragma: 'no-cache',
  'x-content-type-options': 'nosniff',
  'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
});

/** Builds a standardized JSON success response with zero-trust security headers. */
export function createSuccessfulResponse<T>(
  message: string,
  data?: T,
  statusCode = 200,
  extraHeaders: Record<string, string> = {},
): HttpResponse<T> {
  const body: ApiResponseEnvelope<T> = data !== undefined
    ? { code: statusCode, type: 'Success', message, data }
    : { code: statusCode, type: 'Success', message };

  return {
    statusCode,
    headers: { ...DEFAULT_SECURITY_HEADERS, ...extraHeaders },
    body,
  };
}

/** Builds a standardized JSON failure response with zero-trust security headers. */
export function createFailedResponse(
  type: string,
  message: string,
  statusCode = 400,
  errorCode?: string,
): HttpResponse<{ errorCode: string } | undefined> {
  const body: ApiResponseEnvelope<{ errorCode: string } | undefined> = errorCode
    ? { code: statusCode, type, message, data: { errorCode } }
    : { code: statusCode, type, message };

  return {
    statusCode,
    headers: { ...DEFAULT_SECURITY_HEADERS },
    body,
  };
}
