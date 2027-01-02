import net from 'node:net';
import { HTTP_STATUS } from '#src/constants/httpStatus';
import { SecurityDomainError } from '#src/errors/index';

/** Supported outbound SSRF URL schemes. */
export const SSRF_ALLOWED_SCHEMES = Object.freeze({ HTTPS: 'https:', WSS: 'wss:' } as const);
export type SsrfAllowedScheme = (typeof SSRF_ALLOWED_SCHEMES)[keyof typeof SSRF_ALLOWED_SCHEMES];
const SSRF_ALLOWED_SCHEME_SET: ReadonlySet<unknown> = new Set(Object.values(SSRF_ALLOWED_SCHEMES));
export const isSsrfAllowedScheme = (value: unknown): value is SsrfAllowedScheme => SSRF_ALLOWED_SCHEME_SET.has(value);

/** Canonical SSRF rejection error codes and coupled messages. */
export const SSRF_ERROR_CODES = Object.freeze({
  INVALID_URL: 'SSRF_INVALID_URL',
  SCHEME_BLOCKED: 'SSRF_SCHEME_BLOCKED',
  CREDENTIALS_BLOCKED: 'SSRF_CREDENTIALS_BLOCKED',
  PORT_BLOCKED: 'SSRF_PORT_BLOCKED',
  PRIVATE_IP_BLOCKED: 'SSRF_PRIVATE_IP_BLOCKED',
  HOST_NOT_ALLOWLISTED: 'SSRF_HOST_NOT_ALLOWLISTED',
} as const);
export type SsrfErrorCode = (typeof SSRF_ERROR_CODES)[keyof typeof SSRF_ERROR_CODES];
const SSRF_ERROR_CODE_SET: ReadonlySet<unknown> = new Set(Object.values(SSRF_ERROR_CODES));
export const isSsrfErrorCode = (value: unknown): value is SsrfErrorCode => SSRF_ERROR_CODE_SET.has(value);

/** Coupled error messages for canonical `SSRF_ERROR_CODES`. */
export const SSRF_ERROR_REGISTRY: Readonly<Record<SsrfErrorCode, string>> = Object.freeze({
  SSRF_INVALID_URL: 'Malformed outbound URL.',
  SSRF_SCHEME_BLOCKED: 'Outbound URL scheme is not permitted.',
  SSRF_CREDENTIALS_BLOCKED: 'URL userinfo credentials are not permitted.',
  SSRF_PORT_BLOCKED: 'Outbound port is not allowlisted.',
  SSRF_PRIVATE_IP_BLOCKED: 'Private, loopback, or metadata IP target is blocked.',
  SSRF_HOST_NOT_ALLOWLISTED: 'Outbound host is not in the allowlist.',
});

const BLOCKED_INTERNAL_SUFFIXES = Object.freeze(['.localhost', '.local', '.internal'] as const);
const BLOCKED_IPV6_PREFIXES = Object.freeze(['fc', 'fd', 'ff'] as const);
const DEFAULT_HTTPS_PORT = 443;

/** Explicit hostname, port, and scheme allowlist policy for fail-closed outbound SSRF validation. */
export interface SsrfAllowlistPolicy {
  readonly allowedHosts: ReadonlyArray<string>;
  readonly allowedPorts?: ReadonlyArray<number> | undefined;
  readonly allowedSchemes?: ReadonlyArray<SsrfAllowedScheme> | undefined;
}

/** Validated outbound HTTPS URL normalized for downstream HTTP client dispatch. */
export interface ValidatedEgressUrl {
  readonly url: URL;
  readonly href: string;
  readonly hostname: string;
  readonly port: number;
}

const ssrfError = (code: SsrfErrorCode, message = SSRF_ERROR_REGISTRY[code]): never => {
  throw new SecurityDomainError('Forbidden', code, message, HTTP_STATUS.FORBIDDEN);
};

function isBlockedIpv4Octets(a: number, b: number, c: number): boolean {
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && ((b === 0 && (c === 0 || c === 2)) || b === 168)) return true;
  return a === 198 && (b === 18 || b === 19);
}

function isBlockedIpv4(host: string): boolean {
  const nums = host.split('.').map(Number);
  const [a, b, c, d] = nums;
  if (a === undefined || b === undefined || c === undefined || d === undefined) return true;
  return nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255) || isBlockedIpv4Octets(a, b, c);
}

function isBlockedIpv6(host: string): boolean {
  const lower = host.toLowerCase();
  if (lower === '::' || lower === '::1' || /^fe[89ab]/.test(lower)) return true;
  if (BLOCKED_IPV6_PREFIXES.some((p) => lower.startsWith(p))) return true;

  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (net.isIPv4(mapped)) return isBlockedIpv4(mapped);
    const [hiHex, loHex] = mapped.split(':');
    const [hi, lo] = [Number.parseInt(hiHex ?? '', 16), Number.parseInt(loHex ?? '', 16)];
    return Number.isInteger(hi) && Number.isInteger(lo)
      ? isBlockedIpv4Octets((hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff)
      : true;
  }

  return /^0+1?$/.test(lower.replace(/:/g, ''));
}

const normalizeHost = (hostname: string): string => {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  return lower.startsWith('[') && lower.endsWith(']') ? lower.slice(1, -1) : lower;
};

/** Validates an outbound URL fail-closed against scheme, userinfo, port, private/metadata IPs, and allowlist. */
export function validateOutboundUrl(rawUrl: string, policy: SsrfAllowlistPolicy): ValidatedEgressUrl {
  const trimmed = rawUrl.trim();
  if (!trimmed) ssrfError(SSRF_ERROR_CODES.INVALID_URL, 'Outbound URL must be non-empty.');
  let parsed: URL;
  try { parsed = new URL(trimmed); } catch { return ssrfError(SSRF_ERROR_CODES.INVALID_URL); }

  const allowedSchemes: ReadonlyArray<string> = policy.allowedSchemes ?? [SSRF_ALLOWED_SCHEMES.HTTPS];
  if (!allowedSchemes.includes(parsed.protocol)) {
    ssrfError(SSRF_ERROR_CODES.SCHEME_BLOCKED, `Only ${allowedSchemes.join(', ')} outbound URLs are permitted.`);
  }
  if (parsed.username !== '' || parsed.password !== '') ssrfError(SSRF_ERROR_CODES.CREDENTIALS_BLOCKED);

  const port = parsed.port === '' ? DEFAULT_HTTPS_PORT : Number(parsed.port);
  if (!Number.isInteger(port) || !(policy.allowedPorts ?? [DEFAULT_HTTPS_PORT]).includes(port)) ssrfError(SSRF_ERROR_CODES.PORT_BLOCKED);

  const hostname = normalizeHost(parsed.hostname);
  const internal = hostname === 'localhost' || BLOCKED_INTERNAL_SUFFIXES.some((s) => hostname.endsWith(s));
  if (internal || (net.isIPv4(hostname) && isBlockedIpv4(hostname)) || (net.isIPv6(hostname) && isBlockedIpv6(hostname))) {
    ssrfError(SSRF_ERROR_CODES.PRIVATE_IP_BLOCKED);
  }
  if (!new Set(policy.allowedHosts.map(normalizeHost).filter(Boolean)).has(hostname)) ssrfError(SSRF_ERROR_CODES.HOST_NOT_ALLOWLISTED);
  return { url: parsed, href: parsed.href, hostname, port };
}

/** Returns the validated HTTPS href or throws a 403 `SecurityDomainError`. */
export const assertAllowedOutboundUrl = (rawUrl: string, policy: SsrfAllowlistPolicy): string =>
  validateOutboundUrl(rawUrl, policy).href;