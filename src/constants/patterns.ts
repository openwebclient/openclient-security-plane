/**
 * Shared non-trivial regular expression constants for validation, normalization,
 * and PII scrubbing across the security plane.
 *
 * @module constants/patterns
 */

/** Bounded safe opaque identifier (`1..128` alphanumeric, `.`, `_`, `:`, `-` characters). */
export const SAFE_IDENTIFIER_128_PATTERN = /^[a-zA-Z0-9._:-]{1,128}$/;

/** Lowercase 64-character hexadecimal SHA-256 digest pattern. */
export const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/;

/** Trailing forward slash run pattern for normalizing base URLs and origin strings. */
export const TRAILING_SLASHES_PATTERN = /\/+$/;

/** Global inline email address pattern for PII scrubbing. */
export const EMAIL_ADDRESS_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

/** Global CRLF line-ending pattern for subtitle/text normalization. */
export const CRLF_PATTERN = /\r\n/g;

/** Global whitespace run pattern for normalizing device fingerprint strings. */
export const WHITESPACE_RUN_PATTERN = /\s+/g;

/** Case-insensitive audit record key pattern for redacting sensitive fields. */
export const SENSITIVE_AUDIT_KEY_PATTERN = /token|secret|password|cookie|key/i;
