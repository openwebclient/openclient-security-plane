import crypto from 'node:crypto';

/**
 * Public JSON Web Key exposed on `/.well-known/jwks.json` for stateless JWT verification.
 */
export interface PublicJwk {
  kty: string;
  crv?: string;
  x?: string;
  y?: string;
  alg: string;
  use: 'sig';
  kid: string;
}

/**
 * Asymmetric signing and symmetric vault-encryption boundary backed by AWS KMS in production
 * and ephemeral in-process `node:crypto` keys for zero-cost offline verification.
 */
export interface KmsCryptoProvider {
  readonly signingKeyId: string;
  readonly vaultKeyId: string;
  signBytes(payload: Buffer): Promise<Buffer>;
  verifyBytes(payload: Buffer, signature: Buffer): Promise<boolean>;
  getPublicJwk(): Promise<PublicJwk>;
  encryptSecret(plaintext: string): Promise<string>;
  decryptSecret(ciphertext: string): Promise<string>;
}

const GCM_IV_BYTES = 12;
const GCM_TAG_BYTES = 16;

/**
 * Creates a zero-dependency local KMS-compatible provider using P-256 (`ES256`) for
 * asymmetric signing and a separate AES-256-GCM key for vault envelope encryption.
 */
export function createLocalKmsCryptoProvider(
  signingKeyId = 'alias/openclient-jwt-signing',
  vaultKeyId = 'alias/openclient-oauth-vault',
): KmsCryptoProvider {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const vaultKey = crypto.randomBytes(32);

  async function signBytes(payload: Buffer): Promise<Buffer> {
    return crypto.sign('sha256', payload, { key: privateKey, dsaEncoding: 'ieee-p1363' });
  }

  async function verifyBytes(payload: Buffer, signature: Buffer): Promise<boolean> {
    return crypto.verify('sha256', payload, { key: publicKey, dsaEncoding: 'ieee-p1363' }, signature);
  }

  async function getPublicJwk(): Promise<PublicJwk> {
    const exported = publicKey.export({ format: 'jwk' }) as { kty?: string; crv?: string; x?: string; y?: string };

    return {
      kty: exported.kty ?? 'EC',
      crv: exported.crv ?? 'P-256',
      x: exported.x,
      y: exported.y,
      alg: 'ES256',
      use: 'sig',
      kid: signingKeyId,
    };
  }

  async function encryptSecret(plaintext: string): Promise<string> {
    const iv = crypto.randomBytes(GCM_IV_BYTES);
    const cipher = crypto.createCipheriv('aes-256-gcm', vaultKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    return Buffer.concat([iv, tag, encrypted]).toString('base64url');
  }

  async function decryptSecret(ciphertext: string): Promise<string> {
    const raw = Buffer.from(ciphertext, 'base64url');
    if (raw.length <= GCM_IV_BYTES + GCM_TAG_BYTES) {
      throw new Error('Malformed vault ciphertext.');
    }

    const iv = raw.subarray(0, GCM_IV_BYTES);
    const tag = raw.subarray(GCM_IV_BYTES, GCM_IV_BYTES + GCM_TAG_BYTES);
    const body = raw.subarray(GCM_IV_BYTES + GCM_TAG_BYTES);

    const decipher = crypto.createDecipheriv('aes-256-gcm', vaultKey, iv);
    decipher.setAuthTag(tag);

    return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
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
