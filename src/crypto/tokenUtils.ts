import crypto from 'node:crypto';
import { SENSITIVE_AUDIT_KEY_PATTERN } from '#src/constants/patterns';
import { REDACTED_AUDIT_FIELDS } from '#src/constants/security';
import type { KmsCryptoProvider } from './kmsSigner.ts';

/** Standard JWT payload claims with extensible custom claim properties. */
export interface JwtClaims {
  readonly iss?: string;
  readonly sub?: string;
  readonly aud?: string | readonly string[];
  readonly exp?: number;
  readonly nbf?: number;
  readonly iat?: number;
  readonly jti?: string;
  readonly [claim: string]: unknown;
}

/** Signed CloudFront custom policy cookies for edge playback. */
export interface CloudFrontSignedCookies {
  readonly 'CloudFront-Policy': string;
  readonly 'CloudFront-Signature': string;
  readonly 'CloudFront-Key-Pair-Id': string;
}

/** Structured audit payload accepted by `redactSensitiveFields`. */
export interface AuditRecord {
  [key: string]: unknown;
}

/** Decoded JWT header and payload claims returned after cryptographic verification. */
export interface VerifiedJwt<TClaims extends JwtClaims = JwtClaims> {
  readonly header: { readonly alg: string; readonly typ: string; readonly kid: string };
  readonly claims: TClaims;
}

const USER_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function isPlainRecord(value: unknown): value is AuditRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Computes lowercase SHA-256 hex digest for token hashing and checksum comparison. */
export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Generates a URL-safe cryptographically random opaque token. */
export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

/** Generates a human-enterable RFC 8628 user verification code (`XXX-XXX`). */
export function generateUserCode(): string {
  const bytes = crypto.randomBytes(6);
  const chars: string[] = [];
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i] ?? 0;
    chars.push(USER_CODE_ALPHABET[byte % USER_CODE_ALPHABET.length] ?? 'A');
  }
  return `${chars.slice(0, 3).join('')}-${chars.slice(3).join('')}`;
}

/** Signs claims into an ES256 compact JWS using the configured KMS provider. */
export async function signJwt(claims: JwtClaims, kms: KmsCryptoProvider): Promise<string> {
  const header = { alg: 'ES256', typ: 'JWT', kid: kms.signingKeyId };
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url');
  const encodedClaims = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signingInput = `${encodedHeader}.${encodedClaims}`;
  const signature = await kms.signBytes(Buffer.from(signingInput, 'utf8'));
  return `${signingInput}.${signature.toString('base64url')}`;
}

/** Verifies ES256 signature and `exp` claim of a compact JWT, returning `null` if invalid or expired. */
export async function verifyJwt(
  token: string,
  kms: KmsCryptoProvider,
  nowEpochSec: number,
): Promise<VerifiedJwt | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedClaims, encodedSig] = parts;
  if (!encodedHeader || !encodedClaims || !encodedSig) return null;

  try {
    const rawHeader: unknown = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
    if (!isPlainRecord(rawHeader)) return null;

    const kid = typeof rawHeader['kid'] === 'string' ? rawHeader['kid'] : undefined;
    const valid = await kms.verifyBytes(
      Buffer.from(`${encodedHeader}.${encodedClaims}`, 'utf8'),
      Buffer.from(encodedSig, 'base64url'),
      kid,
    );
    if (!valid) return null;

    const rawClaims: unknown = JSON.parse(Buffer.from(encodedClaims, 'base64url').toString('utf8'));
    if (!isPlainRecord(rawClaims)) return null;

    const exp = typeof rawClaims['exp'] === 'number' ? rawClaims['exp'] : 0;
    if (exp > 0 && nowEpochSec >= exp) return null;

    return {
      header: {
        alg: typeof rawHeader['alg'] === 'string' ? rawHeader['alg'] : '',
        typ: typeof rawHeader['typ'] === 'string' ? rawHeader['typ'] : '',
        kid: kid ?? '',
      },
      claims: rawClaims,
    };
  } catch {
    return null;
  }
}

/** Signs CloudFront custom policy cookies for time-bounded HLS/DASH edge playback. */
export async function buildCloudFrontSignedCookies(
  resourcePattern: string,
  expiresAtEpochSec: number,
  keyPairId: string,
  kms: KmsCryptoProvider,
): Promise<CloudFrontSignedCookies> {
  const policyJson = JSON.stringify({
    Statement: [{ Resource: resourcePattern, Condition: { DateLessThan: { 'AWS:EpochTime': expiresAtEpochSec } } }],
  });
  const encodedPolicy = Buffer.from(policyJson, 'utf8').toString('base64url');
  const signature = (await kms.signBytes(Buffer.from(policyJson, 'utf8'))).toString('base64url');
  return Object.freeze({
    'CloudFront-Policy': encodedPolicy,
    'CloudFront-Signature': signature,
    'CloudFront-Key-Pair-Id': keyPairId,
  });
}

/** Recursively redacts sensitive tokens, secrets, cookies, and keys from audit records. */
export function redactSensitiveFields(input: AuditRecord): AuditRecord {
  const output: AuditRecord = {};
  for (const [key, value] of Object.entries(input)) {
    if (REDACTED_AUDIT_FIELDS.has(key) || SENSITIVE_AUDIT_KEY_PATTERN.test(key)) {
      output[key] = '[REDACTED]';
    } else if (isPlainRecord(value)) {
      output[key] = redactSensitiveFields(value);
    } else {
      output[key] = value;
    }
  }
  return output;
}
