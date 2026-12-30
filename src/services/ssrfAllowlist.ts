import net from 'node:net';
import { SecurityDomainError } from '#src/errors/index';

/** Explicit hostname, port, and scheme allowlist policy for fail-closed outbound SSRF validation. */
export interface SsrfAllowlistPolicy {
  readonly allowedHosts: ReadonlyArray<string>;
  readonly allowedPorts?: ReadonlyArray<number> | undefined;
  readonly allowedSchemes?: ReadonlyArray<'https:' | 'wss:'> | undefined;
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

  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  return false;
}

function isBlockedIpv4(host: string): boolean {
  const nums = host.split('.').map(Number);
  const [a, b, c, d] = nums;
  if (a === undefined || b === undefined || c === undefined || d === undefined) return true;
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  return isBlockedIpv4Octets(a, b, c);
}

function isBlockedIpv6(host: string): boolean {
  const lower = host.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('ff')) return true;
  if (/^fe[89ab]/.test(lower)) return true;

  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (net.isIPv4(mapped)) return isBlockedIpv4(mapped);
    const [hiHex, loHex] = mapped.split(':');
    const hi = Number.parseInt(hiHex ?? '', 16);
    const lo = Number.parseInt(loHex ?? '', 16);
    return Number.isInteger(hi) && Number.isInteger(lo)
      ? isBlockedIpv4Octets((hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff)
      : true;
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
  if (!trimmed) throw new SecurityDomainError('Forbidden', 'SSRF_INVALID_URL', 'Outbound URL must be non-empty.', 403);

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new SecurityDomainError('Forbidden', 'SSRF_INVALID_URL', 'Malformed outbound URL.', 403);
  }

  const allowedSchemes: ReadonlyArray<string> = policy.allowedSchemes ?? ['https:'];
  if (!allowedSchemes.includes(parsed.protocol)) {
    throw new SecurityDomainError(
      'Forbidden',
      'SSRF_SCHEME_BLOCKED',
      `Only ${allowedSchemes.join(', ')} outbound URLs are permitted.`,
      403,
    );
  }
  if (parsed.username !== '' || parsed.password !== '') {
    throw new SecurityDomainError('Forbidden', 'SSRF_CREDENTIALS_BLOCKED', 'URL userinfo credentials are not permitted.', 403);
  }

  const port = parsed.port === '' ? 443 : Number(parsed.port);
  if (!Number.isInteger(port) || !(policy.allowedPorts ?? [443]).includes(port)) {
    throw new SecurityDomainError('Forbidden', 'SSRF_PORT_BLOCKED', 'Outbound port is not allowlisted.', 403);
  }

  const hostname = normalizeHost(parsed.hostname);
  const internal = hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal');
  if (internal || (net.isIPv4(hostname) && isBlockedIpv4(hostname)) || (net.isIPv6(hostname) && isBlockedIpv6(hostname))) {
    throw new SecurityDomainError('Forbidden', 'SSRF_PRIVATE_IP_BLOCKED', 'Private, loopback, or metadata IP target is blocked.', 403);
  }

  const allowedSet = new Set(policy.allowedHosts.map(normalizeHost).filter(Boolean));
  if (!allowedSet.has(hostname)) {
    throw new SecurityDomainError('Forbidden', 'SSRF_HOST_NOT_ALLOWLISTED', 'Outbound host is not in the allowlist.', 403);
  }
  return { url: parsed, href: parsed.href, hostname, port };
}

/** Returns the validated HTTPS href or throws a 403 `SecurityDomainError`. */
export function assertAllowedOutboundUrl(rawUrl: string, policy: SsrfAllowlistPolicy): string {
  return validateOutboundUrl(rawUrl, policy).href;
}
