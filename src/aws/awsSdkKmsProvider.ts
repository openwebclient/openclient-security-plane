import type { KmsCryptoProvider, PublicJwk } from '../crypto/kmsSigner.ts';
import { derToIeeeP1363, ieeeP1363ToDer, spkiDerToPublicJwk } from './ecdsaEncoding.ts';

/**
 * Structural AWS KMS transport decoupled from `@aws-sdk/client-kms` imports so offline
 * tests exercise DER/P1363 normalization and key-ID isolation without AWS credentials.
 */
export interface AwsKmsTransport {
  sign(params: { keyId: string; message: Buffer; signingAlgorithm: 'ECDSA_SHA_256' }): Promise<Buffer>;
  verify(params: {
    keyId: string;
    message: Buffer;
    signature: Buffer;
    signingAlgorithm: 'ECDSA_SHA_256';
  }): Promise<boolean>;
  getPublicKey(params: { keyId: string }): Promise<Buffer>;
  encrypt(params: { keyId: string; plaintext: Buffer }): Promise<Buffer>;
  decrypt(params: { keyId: string; ciphertextBlob: Buffer }): Promise<Buffer>;
}

/**
 * Configuration binding split asymmetric signing and symmetric vault KMS keys.
 */
export interface AwsSdkKmsProviderOptions {
  signingKeyId: string;
  vaultKeyId: string;
  transport: AwsKmsTransport;
}

/**
 * Implements `KmsCryptoProvider` over AWS KMS with split key isolation, DER-to-P1363
 * `ES256` signature normalization, and per-container `PublicJwk` caching.
 */
export function createAwsSdkKmsProvider(options: AwsSdkKmsProviderOptions): KmsCryptoProvider {
  if (!options.signingKeyId.trim() || !options.vaultKeyId.trim()) {
    throw new TypeError('createAwsSdkKmsProvider: signingKeyId and vaultKeyId are required.');
  }

  const { signingKeyId, vaultKeyId, transport } = options;
  let cachedJwk: PublicJwk | null = null;

  async function signBytes(payload: Buffer): Promise<Buffer> {
    const der = await transport.sign({
      keyId: signingKeyId,
      message: payload,
      signingAlgorithm: 'ECDSA_SHA_256',
    });

    return derToIeeeP1363(der);
  }

  async function verifyBytes(payload: Buffer, signature: Buffer): Promise<boolean> {
    const der = ieeeP1363ToDer(signature);

    return transport.verify({
      keyId: signingKeyId,
      message: payload,
      signature: der,
      signingAlgorithm: 'ECDSA_SHA_256',
    });
  }

  async function getPublicJwk(): Promise<PublicJwk> {
    if (cachedJwk) return cachedJwk;

    const spkiDer = await transport.getPublicKey({ keyId: signingKeyId });
    cachedJwk = spkiDerToPublicJwk(spkiDer, signingKeyId);

    return cachedJwk;
  }

  async function encryptSecret(plaintext: string): Promise<string> {
    const ciphertext = await transport.encrypt({
      keyId: vaultKeyId,
      plaintext: Buffer.from(plaintext, 'utf8'),
    });

    return ciphertext.toString('base64url');
  }

  async function decryptSecret(ciphertext: string): Promise<string> {
    const raw = Buffer.from(ciphertext, 'base64url');
    if (raw.length === 0) {
      throw new Error('Malformed vault ciphertext.');
    }

    const plaintext = await transport.decrypt({
      keyId: vaultKeyId,
      ciphertextBlob: raw,
    });

    return plaintext.toString('utf8');
  }

  return Object.freeze({
    signingKeyId,
    vaultKeyId,
    signBytes,
    verifyBytes,
    getPublicJwk,
    encryptSecret,
    decryptSecret,
  });
}
