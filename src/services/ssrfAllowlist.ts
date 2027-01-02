import net from 'node:net';
import {
  BLOCKED_INTERNAL_SUFFIXES,
  BLOCKED_IPV6_PREFIXES,
  DEFAULT_HTTPS_PORT,
  SSRF_ALLOWED_SCHEMES,
  SSRF_ERROR_CODES,
  ssrfError,
  type SsrfAllowedScheme,
} from './ssrfConstants.ts';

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
  if (nums.length !== 4 || nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const a = nums[0];
  const b = nums[1];
  const c = nums[2];
  return a === undefined || b === undefined || c === undefined || isBlockedIpv4Octets(a, b, c);
}

function isBlockedIpv6(host: string): boolean {
  const lower = host.toLowerCase();
  if (lower === '::' || lower === '::1' || /^fe[89ab]/.test(lower)) {
    return true;
  }
  if (BLOCKED_IPV6_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return true;
  }

  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (net.isIPv4(mapped)) {
      return isBlockedIpv4(mapped);
    }

    const parts = mapped.split(':');
    const hi = Number.parseInt(parts[0] ?? '', 16);
    const lo = Number.parseInt(parts[1] ?? '', 16);
    if (!Number.isInteger(hi) || !Number.isInteger(lo)) {
      return true;
    }
    return isBlockedIpv4Octets((hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff);
  }

  return /^0+1?$/.test(lower.replace(/:/g, ''));
}

function normalizeHost(hostname: string): string {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  return lower.startsWith('[') && lower.endsWith(']') ? lower.slice(1, -1) : lower;
}

/** Validates an outbound URL fail-closed against scheme, userinfo, port, private/metadata IPs, and allowlist. */
export function validateOutboundUrl(rawUrl: string, policy: SsrfAllowlistPolicy): ValidatedEgressUrl {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    ssrfError(SSRF_ERROR_CODES.INVALID_URL, 'Outbound URL must be non-empty.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    ssrfError(SSRF_ERROR_CODES.INVALID_URL);
  }

  const allowedSchemes: ReadonlyArray<string> = policy.allowedSchemes ?? [SSRF_ALLOWED_SCHEMES.HTTPS];
  if (!allowedSchemes.includes(parsed.protocol)) {
    ssrfError(SSRF_ERROR_CODES.SCHEME_BLOCKED, `Only ${allowedSchemes.join(', ')} outbound URLs are permitted.`);
  }
  if (parsed.username !== '' || parsed.password !== '') {
    ssrfError(SSRF_ERROR_CODES.CREDENTIALS_BLOCKED);
  }

  const port = parsed.port === '' ? DEFAULT_HTTPS_PORT : Number(parsed.port);
  const allowedPorts = policy.allowedPorts ?? [DEFAULT_HTTPS_PORT];
  if (!Number.isInteger(port) || !allowedPorts.includes(port)) {
    ssrfError(SSRF_ERROR_CODES.PORT_BLOCKED);
  }

  const hostname = normalizeHost(parsed.hostname);
  const isInternalHost =
    hostname === 'localhost' || BLOCKED_INTERNAL_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
  if (
    isInternalHost ||
    (net.isIPv4(hostname) && isBlockedIpv4(hostname)) ||
    (net.isIPv6(hostname) && isBlockedIpv6(hostname))
  ) {
    ssrfError(SSRF_ERROR_CODES.PRIVATE_IP_BLOCKED);
  }

  const allowedHosts = new Set(policy.allowedHosts.map(normalizeHost).filter(Boolean));
  if (!allowedHosts.has(hostname)) {
    ssrfError(SSRF_ERROR_CODES.HOST_NOT_ALLOWLISTED);
  }

  return { url: parsed, href: parsed.href, hostname, port };
}

/** Returns the validated HTTPS href or throws a 403 `SecurityDomainError`. */
export function assertAllowedOutboundUrl(rawUrl: string, policy: SsrfAllowlistPolicy): string {
  return validateOutboundUrl(rawUrl, policy).href;
}
