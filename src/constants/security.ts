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
} as const);

/**
 * Ordered maturity rating ladder used to enforce parental content boundaries.
 */
export const MATURITY_RANK: Readonly<Record<string, number>> = Object.freeze({
  G: 1,
  PG: 2,
  'PG-13': 3,
  'TV-MA': 4,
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
