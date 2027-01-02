import { HTTP_STATUS } from './httpStatus.ts';
import type { ApiResponseEnvelope, HttpResponse, SecurityAuditRecord } from '#src/types/event';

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
  statusCode: number = HTTP_STATUS.OK,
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
  statusCode: number = HTTP_STATUS.BAD_REQUEST,
  errorCode?: string,
  retryAfterSeconds?: number,
): HttpResponse<{ errorCode: string; retryAfterSeconds?: number } | undefined> {
  const data = errorCode
    ? {
        errorCode,
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
      }
    : undefined;
  const body: ApiResponseEnvelope<{ errorCode: string; retryAfterSeconds?: number } | undefined> = data
    ? { code: statusCode, type, message, data }
    : { code: statusCode, type, message };

  const extraHeaders: Record<string, string> =
    retryAfterSeconds !== undefined ? { 'retry-after': String(retryAfterSeconds) } : {};

  return {
    statusCode,
    headers: { ...DEFAULT_SECURITY_HEADERS, ...extraHeaders },
    body,
  };
}

/** Builds a standardized `SecurityAuditRecord` envelope. */
export function createSecurityAuditRecord(input: SecurityAuditRecord): SecurityAuditRecord {
  return {
    timestamp: input.timestamp,
    correlationId: input.correlationId,
    eventType: input.eventType,
    severity: input.severity,
    details: input.details,
  };
}
