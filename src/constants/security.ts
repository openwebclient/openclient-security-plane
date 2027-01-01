import { BEX_ERROR_CODES } from '#contracts/index';

/**
 * Five-tier business restriction error codes aligned with RFC-001 §8.3.
 * Business restrictions never trigger technical P0 incident alerts.
 */
export const BEX_CODES = BEX_ERROR_CODES;

/**
 * Structured security audit event identifiers emitted for anomaly detection.
 */
export const SECURITY_AUDIT_EVENTS = Object.freeze({
  DEVICE_AUTH_STARTED: 'SECURITY_DEVICE_AUTH_STARTED',
  DEVICE_AUTH_APPROVED: 'SECURITY_DEVICE_AUTH_APPROVED',
  DEVICE_AUTH_REVOKED: 'SECURITY_DEVICE_AUTH_REVOKED',
  DEVICE_AUTH_QR_GENERATED: 'SECURITY_DEVICE_AUTH_QR_GENERATED',
  DEVICE_AUTH_QR_VERIFIED: 'SECURITY_DEVICE_AUTH_QR_VERIFIED',
  DEVICE_AUTH_FINGERPRINT_MISMATCH: 'SECURITY_DEVICE_AUTH_FINGERPRINT_MISMATCH',
  DEVICE_AUTH_RATE_LIMITED: 'SECURITY_DEVICE_AUTH_RATE_LIMITED',
  DEVICE_AUTH_REPLAY_REJECTED: 'SECURITY_DEVICE_AUTH_REPLAY_REJECTED',
  TOKEN_ISSUED: 'SECURITY_TOKEN_ISSUED',
  TOKEN_ROTATED: 'SECURITY_TOKEN_ROTATED',
  TOKEN_REUSE_DETECTED: 'SECURITY_TOKEN_REUSE_DETECTED',
  PLAYBACK_AUTHORIZED: 'SECURITY_PLAYBACK_AUTHORIZED',
  PLAYBACK_BLOCKED: 'SECURITY_PLAYBACK_BLOCKED',
  OAUTH_VAULT_STORED: 'SECURITY_OAUTH_VAULT_STORED',
  OAUTH_VAULT_REFRESHED: 'SECURITY_OAUTH_VAULT_REFRESHED',
  OAUTH_VAULT_CORRUPT_DELETED: 'SECURITY_OAUTH_VAULT_CORRUPT_DELETED',
  FEATURE_FLAG_UPDATED: 'SECURITY_FEATURE_FLAG_UPDATED',
  REMOTE_CONFIG_UPDATED: 'SECURITY_REMOTE_CONFIG_UPDATED',
  PROFILE_CREATED: 'SECURITY_PROFILE_CREATED',
  PROFILE_UPDATED: 'SECURITY_PROFILE_UPDATED',
  PROFILE_DELETED: 'SECURITY_PROFILE_DELETED',
  PROFILE_PIN_UPDATED: 'SECURITY_PROFILE_PIN_UPDATED',
  PROFILE_PIN_VERIFIED: 'SECURITY_PROFILE_PIN_VERIFIED',
  PROFILE_PREFERENCES_SYNCED: 'SECURITY_PROFILE_PREFERENCES_SYNCED',
  INGEST_UPLOAD_PRESIGNED: 'SECURITY_INGEST_UPLOAD_PRESIGNED',
  INGEST_UPLOAD_FINALIZED: 'SECURITY_INGEST_UPLOAD_FINALIZED',
  INGEST_UPLOAD_QUARANTINED: 'SECURITY_INGEST_UPLOAD_QUARANTINED',
  INGEST_PROBE_PASSED: 'SECURITY_INGEST_PROBE_PASSED',
  INGEST_PROBE_QUARANTINED: 'SECURITY_INGEST_PROBE_QUARANTINED',
  INGEST_PROBE_REJECTED: 'SECURITY_INGEST_PROBE_REJECTED',
} as const);

/**
 * Single-table DynamoDB partition key prefixes enforced by IAM `dynamodb:LeadingKeys`.
 */
export const PARTITION_PREFIXES = Object.freeze({
  DEVICE: 'DEVICE#',
  USER_CODE: 'USERCODE#',
  TOKEN_FAMILY: 'TOKEN#',
  RATE_LIMIT: 'RATE_LIMIT#',
  QR_NONCE: 'QR_NONCE#',
  ACTIVATION_AUDIT: 'ACTIVATION_AUDIT#',
  LEASE: 'LEASE#',
  VAULT: 'VAULT#',
  FEATURE_FLAG: 'FEATURE_FLAG#',
  REMOTE_CONFIG: 'REMOTE_CONFIG#',
  FEATURE_AUDIT: 'FEATURE_AUDIT#',
  PROFILE: 'PROFILE#',
  PREFS: 'PREFS#',
  INGEST_IDEM: 'INGEST_IDEM#',
  INGEST_ASSET: 'INGEST_ASSET#',
} as const);

/**
 * Structured security audit severity levels emitted in `SecurityAuditRecord` and `ActivationAuditEntry`.
 */
export const SECURITY_AUDIT_SEVERITIES = Object.freeze({
  INFO: 'INFO',
  WARN: 'WARN',
  HIGH: 'HIGH',
} as const);

/** Validated security audit severity level. */
export type SecurityAuditSeverity =
  (typeof SECURITY_AUDIT_SEVERITIES)[keyof typeof SECURITY_AUDIT_SEVERITIES];

const SECURITY_AUDIT_SEVERITY_SET: ReadonlySet<unknown> = new Set(
  Object.values(SECURITY_AUDIT_SEVERITIES),
);

/** Runtime type guard for `SecurityAuditSeverity`. */
export const isSecurityAuditSeverity = (value: unknown): value is SecurityAuditSeverity =>
  SECURITY_AUDIT_SEVERITY_SET.has(value);

/**
 * RFC 8628 device activation challenge lifecycle statuses.
 */
export const DEVICE_ACTIVATION_STATUSES = Object.freeze({
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  DENIED: 'DENIED',
  REVOKED: 'REVOKED',
} as const);

/** Validated RFC 8628 device activation status. */
export type DeviceActivationStatus =
  (typeof DEVICE_ACTIVATION_STATUSES)[keyof typeof DEVICE_ACTIVATION_STATUSES];

const DEVICE_ACTIVATION_STATUS_SET: ReadonlySet<unknown> = new Set(
  Object.values(DEVICE_ACTIVATION_STATUSES),
);

/** Runtime type guard for `DeviceActivationStatus`. */
export const isDeviceActivationStatus = (value: unknown): value is DeviceActivationStatus =>
  DEVICE_ACTIVATION_STATUS_SET.has(value);

/**
 * Canonical content maturity ratings ordered from least to most restrictive.
 */
export const MATURITY_RATINGS = Object.freeze({
  G: 'G',
  PG: 'PG',
  PG_13: 'PG-13',
  TV_MA: 'TV-MA',
} as const);

/** Validated content maturity rating. */
export type MaturityRating = (typeof MATURITY_RATINGS)[keyof typeof MATURITY_RATINGS];

const MATURITY_RATING_SET: ReadonlySet<unknown> = new Set(Object.values(MATURITY_RATINGS));

/** Runtime type guard for `MaturityRating`. */
export const isMaturityRating = (value: unknown): value is MaturityRating =>
  MATURITY_RATING_SET.has(value);

/**
 * Ordered maturity rating ladder used to enforce parental content boundaries.
 */
export const MATURITY_RANK: Readonly<Record<string, number>> = Object.freeze({
  [MATURITY_RATINGS.G]: 1,
  [MATURITY_RATINGS.PG]: 2,
  [MATURITY_RATINGS.PG_13]: 3,
  [MATURITY_RATINGS.TV_MA]: 4,
});

export const CORRUPT_TOKEN_PROVIDER_CODES: ReadonlyArray<string> = Object.freeze([
  'invalid_grant',
  'revoked_token',
  'corrupt_token',
]);

export const INSUFFICIENT_SCOPE_PROVIDER_CODES: ReadonlyArray<string> = Object.freeze([
  'insufficient_scope',
  'unauthorized_scope',
]);

export const REDACTED_AUDIT_FIELDS: ReadonlySet<string> = new Set([
  'accessToken',
  'refreshToken',
  'authorization',
  'tokenHash',
  'ciphertext',
  'secret',
  'password',
  'cookie',
  'pin',
  'pinHash',
  'pinSalt',
  'currentPin',
  'newPin',
]);
