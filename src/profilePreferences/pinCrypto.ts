import crypto from 'node:crypto';

const SCRYPT_KEYLEN = 32;

/**
 * Generates a salted scrypt digest for a parental-control PIN.
 * Plaintext PINs are never persisted or logged.
 */
export function hashProfilePin(
  pin: string,
  salt: string = crypto.randomBytes(16).toString('hex'),
): { readonly pinSalt: string; readonly pinHash: string } {
  const derived = crypto.scryptSync(pin, salt, SCRYPT_KEYLEN);

  return {
    pinSalt: salt,
    pinHash: derived.toString('hex'),
  };
}

/**
 * Constant-time verification of a candidate parental-control PIN against stored salt and hash.
 */
export function verifyProfilePinHash(candidatePin: string, pinSalt: string, expectedPinHash: string): boolean {
  const derived = crypto.scryptSync(candidatePin, pinSalt, SCRYPT_KEYLEN);
  const expectedBuf = Buffer.from(expectedPinHash, 'hex');
  if (derived.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(derived, expectedBuf);
}
