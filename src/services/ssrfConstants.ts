import { HTTP_STATUS } from '#src/constants/httpStatus';
import { SecurityDomainError } from '#src/errors/index';

/** Supported outbound SSRF URL schemes. */
export const SSRF_ALLOWED_SCHEMES = Object.freeze({
  HTTPS: 'https:',
  WSS: 'wss:',
} as const);

export type SsrfAllowedScheme = (typeof SSRF_ALLOWED_SCHEMES)[keyof typeof SSRF_ALLOWED_SCHEMES];

/** Canonical SSRF rejection error codes. */
export const SSRF_ERROR_CODES = Object.freeze({
  INVALID_URL: 'SSRF_INVALID_URL',
  SCHEME_BLOCKED: 'SSRF_SCHEME_BLOCKED',
  CREDENTIALS_BLOCKED: 'SSRF_CREDENTIALS_BLOCKED',
  PORT_BLOCKED: 'SSRF_PORT_BLOCKED',
  PRIVATE_IP_BLOCKED: 'SSRF_PRIVATE_IP_BLOCKED',
  HOST_NOT_ALLOWLISTED: 'SSRF_HOST_NOT_ALLOWLISTED',
} as const);

export type SsrfErrorCode = (typeof SSRF_ERROR_CODES)[keyof typeof SSRF_ERROR_CODES];

/** Coupled error messages for canonical `SSRF_ERROR_CODES`. */
export const SSRF_ERROR_REGISTRY: Readonly<Record<SsrfErrorCode, string>> = Object.freeze({
  SSRF_INVALID_URL: 'Malformed outbound URL.',
  SSRF_SCHEME_BLOCKED: 'Outbound URL scheme is not permitted.',
  SSRF_CREDENTIALS_BLOCKED: 'URL userinfo credentials are not permitted.',
  SSRF_PORT_BLOCKED: 'Outbound port is not allowlisted.',
  SSRF_PRIVATE_IP_BLOCKED: 'Private, loopback, or metadata IP target is blocked.',
  SSRF_HOST_NOT_ALLOWLISTED: 'Outbound host is not in the allowlist.',
});

export const BLOCKED_INTERNAL_SUFFIXES = Object.freeze([
  '.localhost',
  '.local',
  '.internal',
] as const);

export const BLOCKED_IPV6_PREFIXES = Object.freeze(['fc', 'fd', 'ff'] as const);

export const DEFAULT_HTTPS_PORT = 443;

export function ssrfError(code: SsrfErrorCode, message = SSRF_ERROR_REGISTRY[code]): never {
  throw new SecurityDomainError('Forbidden', code, message, HTTP_STATUS.FORBIDDEN);
}
