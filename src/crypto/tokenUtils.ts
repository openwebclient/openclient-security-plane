import crypto from 'node:crypto';
import { REDACTED_AUDIT_FIELDS } from '../constants/security.ts';
import type { KmsCryptoProvider } from './kmsSigner.ts';

/**
 * Decoded JWT header and payload claims returned after cryptographic verification.
 */
export interface VerifiedJwt<TClaims extends Record<string, unknown> = Record<string, unknown>> {
  header: { alg: string; typ: string; kid: string };
  claims: TClaims;
}

const USER_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function generateUserCode(): string {
  const bytes = crypto.randomBytes(6);
  const chars: string[] = [];

  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i] ?? 0;
    chars.push(USER_CODE_ALPHABET[byte % USER_CODE_ALPHABET.length] ?? 'A');
  }

  return `${chars.slice(0, 3).join('')}-${chars.slice(3).join('')}`;
}

export async function signJwt(
  claims: Record<string, unknown>,
  kms: KmsCryptoProvider,
): Promise<string> {
  const header = { alg: 'ES256', typ: 'JWT', kid: kms.signingKeyId };
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url');
  const encodedClaims = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signingInput = `${encodedHeader}.${encodedClaims}`;

  const signature = await kms.signBytes(Buffer.from(signingInput, 'utf8'));

  return `${signingInput}.${signature.toString('base64url')}`;
}

export async function verifyJwt<TClaims extends Record<string, unknown> = Record<string, unknown>>(
  token: string,
  kms: KmsCryptoProvider,
  nowEpochSec: number,
): Promise<VerifiedJwt<TClaims> | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedClaims, encodedSig] = parts;
  if (!encodedHeader || !encodedClaims || !encodedSig) return null;

  try {
    const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8')) as VerifiedJwt['header'];
    const valid = await kms.verifyBytes(
      Buffer.from(`${encodedHeader}.${encodedClaims}`, 'utf8'),
      Buffer.from(encodedSig, 'base64url'),
      typeof header.kid === 'string' ? header.kid : undefined,
    );
    if (!valid) return null;

    const claims = JSON.parse(Buffer.from(encodedClaims, 'base64url').toString('utf8')) as TClaims;
    const exp = typeof claims.exp === 'number' ? claims.exp : 0;

    if (exp > 0 && nowEpochSec >= exp) return null;

    return { header, claims };
  } catch {
    return null;
  }
}

export async function buildCloudFrontSignedCookies(
  resourcePattern: string,
  expiresAtEpochSec: number,
  keyPairId: string,
  kms: KmsCryptoProvider,
): Promise<Readonly<Record<string, string>>> {
  const policyJson = JSON.stringify({
    Statement: [
      {
        Resource: resourcePattern,
        Condition: { DateLessThan: { 'AWS:EpochTime': expiresAtEpochSec } },
      },
    ],
  });

  const encodedPolicy = Buffer.from(policyJson, 'utf8').toString('base64url');
  const signature = (await kms.signBytes(Buffer.from(policyJson, 'utf8'))).toString('base64url');

  return Object.freeze({
    'CloudFront-Policy': encodedPolicy,
    'CloudFront-Signature': signature,
    'CloudFront-Key-Pair-Id': keyPairId,
  });
}

export function redactSensitiveFields(input: Record<string, unknown>): Record<string, unknown> {
  const output: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(input)) {
    if (REDACTED_AUDIT_FIELDS.has(key) || /token|secret|password|cookie|key/i.test(key)) {
      output[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      output[key] = redactSensitiveFields(value as Record<string, unknown>);
    } else {
      output[key] = value;
    }
  }

  return output;
}
