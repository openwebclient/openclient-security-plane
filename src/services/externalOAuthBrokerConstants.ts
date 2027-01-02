import crypto from 'node:crypto';
import { HTTP_STATUS, type HttpStatusCode } from '#src/constants/httpStatus';
import { SECURITY_AUDIT_EVENTS, SECURITY_AUDIT_SEVERITIES } from '#src/constants/security';
import { MS_PER_SECOND } from '#src/constants/time';
import { SecurityDomainError } from '#src/errors/index';
import type { SecurityAuditRecord } from '#src/types/event';

/** Supported OAuth 2.0 / RFC 8628 grant types for external broker token exchanges. */
export const OAUTH_GRANT_TYPES = Object.freeze({
  AUTHORIZATION_CODE: 'authorization_code',
  DEVICE_CODE: 'urn:ietf:params:oauth:grant-type:device_code',
} as const);

/** Frozen PKCE S256 and DynamoDB key prefix constants for external OAuth sessions. */
export const OAUTH_BROKER_CONSTANTS = Object.freeze({
  PKCE_PREFIX: 'EXT_PKCE#',
  DEVICE_PREFIX: 'EXT_DEVICE#',
  META_SK: 'META',
  RESPONSE_TYPE_CODE: 'code',
  CHALLENGE_METHOD_S256: 'S256',
  DEFAULT_POLL_INTERVAL_SEC: 5,
  SLOW_DOWN_INCREMENT_SEC: 5,
  MIN_TOKEN_TTL_SEC: 60,
  DEFAULT_TOKEN_TTL_SEC: 3600,
} as const);

/** RFC 8628 polling outcomes returned by `ExternalOAuthBrokerService.pollDeviceCodeFlow`. */
export const EXTERNAL_DEVICE_POLL_STATUSES = Object.freeze({
  PENDING: 'PENDING',
  AUTHORIZED: 'AUTHORIZED',
  EXPIRED: 'EXPIRED',
  DENIED: 'DENIED',
} as const);

export type ExternalDevicePollStatus =
  (typeof EXTERNAL_DEVICE_POLL_STATUSES)[keyof typeof EXTERNAL_DEVICE_POLL_STATUSES];

/** Coupled RFC 8628 upstream error-to-poll-status mapping. */
export const OAUTH_DEVICE_POLL_ERRORS = Object.freeze({
  AUTHORIZATION_PENDING: 'authorization_pending',
  SLOW_DOWN: 'slow_down',
  ACCESS_DENIED: 'access_denied',
  EXPIRED_TOKEN: 'expired_token',
} as const);

/** Structured error specification for `ExternalOAuthBrokerService` domain failures. */
export interface OAuthBrokerErrorSpec {
  readonly title: string;
  readonly code: string;
  readonly message: string;
  readonly status: HttpStatusCode;
}

/** Coupled error registry for `ExternalOAuthBrokerService` domain failures. */
export const OAUTH_BROKER_ERRORS = Object.freeze({
  OAUTH_PROVIDER_NOT_FOUND: { title: 'Not Found', code: 'OAUTH_PROVIDER_NOT_FOUND', message: 'Unknown external OAuth provider.', status: HTTP_STATUS.NOT_FOUND },
  OAUTH_STATE_INVALID: { title: 'Unauthorized', code: 'OAUTH_STATE_INVALID', message: 'PKCE state is missing or expired.', status: HTTP_STATUS.UNAUTHORIZED },
  OAUTH_STATE_MISMATCH: { title: 'Unauthorized', code: 'OAUTH_STATE_MISMATCH', message: 'PKCE state validation failed.', status: HTTP_STATUS.UNAUTHORIZED },
  DEVICE_FLOW_UNSUPPORTED: { title: 'Bad Request', code: 'DEVICE_FLOW_UNSUPPORTED', message: 'Provider does not support RFC 8628.', status: HTTP_STATUS.BAD_REQUEST },
  UPSTREAM_DEVICE_AUTH_FAILED: { title: 'Bad Gateway', code: 'UPSTREAM_DEVICE_AUTH_FAILED', message: 'Upstream device auth failed.', status: HTTP_STATUS.BAD_GATEWAY },
  UPSTREAM_DEVICE_AUTH_MALFORMED: { title: 'Bad Gateway', code: 'UPSTREAM_DEVICE_AUTH_MALFORMED', message: 'Invalid RFC 8628 response.', status: HTTP_STATUS.BAD_GATEWAY },
  DEVICE_SESSION_MISMATCH: { title: 'Forbidden', code: 'DEVICE_SESSION_MISMATCH', message: 'Device session ownership mismatch.', status: HTTP_STATUS.FORBIDDEN },
  UPSTREAM_TOKEN_EXCHANGE_FAILED: { title: 'Bad Gateway', code: 'UPSTREAM_TOKEN_EXCHANGE_FAILED', message: 'Token exchange failed.', status: HTTP_STATUS.BAD_GATEWAY },
  UPSTREAM_TOKEN_MALFORMED: { title: 'Bad Gateway', code: 'UPSTREAM_TOKEN_MALFORMED', message: 'Missing access_token in response.', status: HTTP_STATUS.BAD_GATEWAY },
} as const satisfies Record<string, OAuthBrokerErrorSpec>);

export type OAuthBrokerErrorKey = keyof typeof OAUTH_BROKER_ERRORS;

/** Non-empty string field reader for untrusted OAuth/DynamoDB records. */
export const readBrokerStr = (rec: Record<string, unknown>, key: string): string | undefined =>
  typeof rec[key] === 'string' && rec[key].length > 0 ? rec[key] : undefined;

/** Finite number field reader for untrusted OAuth/DynamoDB records. */
export const readBrokerNum = (rec: Record<string, unknown>, key: string): number | undefined =>
  typeof rec[key] === 'number' && Number.isFinite(rec[key]) ? rec[key] : undefined;

/** Returns true when an HTTP status code is in the 2xx success range. */
export const isHttpSuccess = (status: number): boolean =>
  status >= HTTP_STATUS.OK && status < 300;

/** Joins requested OAuth scopes or falls back to the provider's default scopes. */
export const resolveScopes = (
  scopes: ReadonlyArray<string> | undefined,
  defaults: ReadonlyArray<string>,
): string => (scopes?.length ? scopes : defaults).join(' ');

/** Computes a bounded future epoch-second expiration timestamp from an upstream `expires_in` field. */
export const computeTokenExpiry = (
  nowEpochSec: number,
  expiresInSec: number | undefined,
  fallbackTtlSec: number,
): number =>
  nowEpochSec + Math.max(OAUTH_BROKER_CONSTANTS.MIN_TOKEN_TTL_SEC, Math.floor(expiresInSec ?? fallbackTtlSec));

/** Emits a structured `DEVICE_AUTH_STARTED` audit record. */
export const emitDeviceAuthStartedAudit = (
  emitAudit: (record: SecurityAuditRecord) => void,
  nowEpochSec: number,
  correlationId: string,
  userId: string,
  providerId: string,
): void => {
  emitAudit({
    timestamp: new Date(nowEpochSec * MS_PER_SECOND).toISOString(),
    correlationId,
    eventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_STARTED,
    severity: SECURITY_AUDIT_SEVERITIES.INFO,
    details: { userId, providerId },
  });
};

/** Computes the RFC 7636 PKCE S256 code challenge from a code verifier. */
export const computePkceChallenge = (codeVerifier: string): string =>
  crypto.createHash('sha256').update(codeVerifier, 'utf8').digest('base64url');

/** Builds a `SecurityDomainError` from the coupled `OAUTH_BROKER_ERRORS` registry. */
export const buildBrokerError = (
  key: OAuthBrokerErrorKey,
  messageOverride?: string,
): SecurityDomainError => {
  const spec = OAUTH_BROKER_ERRORS[key];
  return new SecurityDomainError(spec.title, spec.code, messageOverride ?? spec.message, spec.status);
};
