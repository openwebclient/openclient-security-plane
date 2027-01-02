import { HTTP_STATUS, type HttpStatusCode } from '#src/constants/httpStatus';
import { SecurityDomainError } from '#src/errors/index';
import type { OAuthVaultStatus } from './serviceHelpers.ts';

/** Supported OAuth 2.0 / RFC 8628 grant types for external broker token exchanges. */
export const OAUTH_GRANT_TYPES = Object.freeze({
  AUTHORIZATION_CODE: 'authorization_code',
  DEVICE_CODE: 'urn:ietf:params:oauth:grant-type:device_code',
} as const);

/** Frozen PKCE S256 and DynamoDB key prefix constants for external OAuth sessions. */
export const OAUTH_BROKER_CONSTANTS = Object.freeze({
  PKCE_PREFIX: 'EXT_PKCE#', DEVICE_PREFIX: 'EXT_DEVICE#', META_SK: 'META',
  RESPONSE_TYPE_CODE: 'code', CHALLENGE_METHOD_S256: 'S256',
  DEFAULT_POLL_INTERVAL_SEC: 5, SLOW_DOWN_INCREMENT_SEC: 5, MIN_TOKEN_TTL_SEC: 60, DEFAULT_TOKEN_TTL_SEC: 3600,
} as const);

/** RFC 8628 polling outcomes returned by `ExternalOAuthBrokerService.pollDeviceCodeFlow`. */
export const EXTERNAL_DEVICE_POLL_STATUSES = Object.freeze({
  PENDING: 'PENDING', AUTHORIZED: 'AUTHORIZED', EXPIRED: 'EXPIRED', DENIED: 'DENIED',
} as const);
export type ExternalDevicePollStatus = (typeof EXTERNAL_DEVICE_POLL_STATUSES)[keyof typeof EXTERNAL_DEVICE_POLL_STATUSES];
const EXTERNAL_DEVICE_POLL_STATUS_SET: ReadonlySet<unknown> = new Set(Object.values(EXTERNAL_DEVICE_POLL_STATUSES));
export const isExternalDevicePollStatus = (value: unknown): value is ExternalDevicePollStatus => EXTERNAL_DEVICE_POLL_STATUS_SET.has(value);

/** Coupled RFC 8628 upstream error-to-poll-status mapping. */
export const OAUTH_DEVICE_POLL_ERRORS = Object.freeze({
  AUTHORIZATION_PENDING: 'authorization_pending', SLOW_DOWN: 'slow_down', ACCESS_DENIED: 'access_denied', EXPIRED_TOKEN: 'expired_token',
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

/** Builds a `SecurityDomainError` from the coupled `OAUTH_BROKER_ERRORS` registry. */
export const buildBrokerError = (key: OAuthBrokerErrorKey): SecurityDomainError => {
  const s = OAUTH_BROKER_ERRORS[key];
  return new SecurityDomainError(s.title, s.code, s.message, s.status);
};

/** Provider-agnostic configuration for an external OAuth2 / RFC-8628 live-streaming identity provider. */
export interface ExternalOAuthProviderConfig {
  readonly providerId: string;
  readonly authorizeEndpoint: string;
  readonly tokenEndpoint: string;
  readonly deviceAuthorizationEndpoint?: string | undefined;
  readonly allowedHosts: ReadonlyArray<string>;
  readonly clientId: string;
  readonly clientSecret?: string | undefined;
  readonly defaultScopes: ReadonlyArray<string>;
}

/** Normalized HTTP response returned by `ExternalOAuthHttpClient`. */
export interface ExternalOAuthHttpResponse {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

/** Outbound form-POST transport injected into `ExternalOAuthBrokerService`. */
export interface ExternalOAuthHttpClient {
  postForm(url: string, formBody: Readonly<Record<string, string>>): Promise<ExternalOAuthHttpResponse>;
}

/** Input to initiate an OAuth2 PKCE S256 authorization flow. */
export interface StartPkceAuthInput {
  readonly userId: string;
  readonly providerId: string;
  readonly redirectUri: string;
  readonly scopes?: ReadonlyArray<string> | undefined;
  readonly correlationId: string;
}

/** Client-safe PKCE authorization redirect payload. */
export interface PkceAuthStartResult {
  readonly providerId: string;
  readonly authorizationUrl: string;
  readonly state: string;
  readonly expiresAtEpochSec: number;
}

/** Input to exchange a one-time PKCE authorization code for KMS-vaulted tokens. */
export interface ExchangePkceCodeInput {
  readonly userId: string;
  readonly providerId: string;
  readonly state: string;
  readonly code: string;
  readonly redirectUri: string;
  readonly correlationId: string;
}

/** Input to start an RFC-8628 device authorization flow for Smart TVs. */
export interface StartExternalDeviceCodeInput {
  readonly userId: string;
  readonly providerId: string;
  readonly scopes?: ReadonlyArray<string> | undefined;
  readonly correlationId: string;
}

/** Client-safe RFC-8628 pairing challenge (omits server-held `device_code`). */
export interface ExternalDeviceCodeStartResult {
  readonly providerId: string;
  readonly sessionId: string;
  readonly userCode: string;
  readonly verificationUri: string;
  readonly verificationUriComplete?: string | undefined;
  readonly expiresAtEpochSec: number;
  readonly intervalSec: number;
}

/** Input to poll an active RFC-8628 device authorization session. */
export interface PollExternalDeviceCodeInput {
  readonly userId: string;
  readonly providerId: string;
  readonly sessionId: string;
  readonly correlationId: string;
}

/** Result of polling an RFC-8628 device authorization session. */
export interface ExternalDevicePollResult {
  readonly status: ExternalDevicePollStatus;
  readonly intervalSec?: number | undefined;
  readonly vaultStatus?: OAuthVaultStatus | undefined;
}
