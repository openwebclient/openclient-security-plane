import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { canonicalizeQrPayload, constantTimeEqual } from './activationCrypto.ts';
import {
  DEVICE_ACTIVATION_SCHEMA_VERSION,
  type QrActivationPayload,
  type SignedQrActivationToken,
} from './activationTypes.ts';

/** Verification result for a signed QR activation token. */
export interface QrSignatureVerification {
  readonly valid: boolean;
  readonly reason?: string | undefined;
  readonly payload?: QrActivationPayload | undefined;
}

/**
 * Signs a canonical QR activation payload using the configured ES256 KMS signing provider.
 */
export async function signQrActivationPayload(
  payload: QrActivationPayload,
  kms: KmsCryptoProvider,
): Promise<SignedQrActivationToken> {
  const canonicalPayload = canonicalizeQrPayload(payload);
  const signature = await kms.signBytes(Buffer.from(canonicalPayload, 'utf8'));

  return {
    schemaVersion: DEVICE_ACTIVATION_SCHEMA_VERSION,
    payload,
    canonicalPayload,
    signature: signature.toString('base64url'),
    alg: 'ES256',
    kid: kms.signingKeyId,
  };
}

/**
 * Verifies schema version, canonical payload integrity, expiry, and ES256 signature of a QR token.
 */
export async function verifyQrActivationPayload(
  token: SignedQrActivationToken,
  kms: KmsCryptoProvider,
  nowEpochSec: number,
): Promise<QrSignatureVerification> {
  if (
    !token
    || token.schemaVersion !== DEVICE_ACTIVATION_SCHEMA_VERSION
    || token.alg !== 'ES256'
    || !token.payload
    || token.payload.schemaVersion !== DEVICE_ACTIVATION_SCHEMA_VERSION
    || typeof token.signature !== 'string'
    || token.signature.length === 0
  ) {
    return { valid: false, reason: 'MALFORMED_QR_TOKEN' };
  }

  const expectedCanonical = canonicalizeQrPayload(token.payload);
  if (!constantTimeEqual(token.canonicalPayload, expectedCanonical)) {
    return { valid: false, reason: 'CANONICAL_PAYLOAD_MISMATCH' };
  }

  if (nowEpochSec >= token.payload.expiresAtEpochSec) {
    return { valid: false, reason: 'QR_TOKEN_EXPIRED' };
  }

  const validSig = await kms.verifyBytes(
    Buffer.from(expectedCanonical, 'utf8'),
    Buffer.from(token.signature, 'base64url'),
    token.kid,
  );

  if (!validSig) {
    return { valid: false, reason: 'INVALID_QR_SIGNATURE' };
  }

  return { valid: true, payload: token.payload };
}
