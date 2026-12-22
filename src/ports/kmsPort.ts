/** Public JSON Web Key exposed on `/.well-known/jwks.json` for stateless JWT verification. */
export interface PublicJwk {
  kty: string;
  crv?: string;
  x?: string;
  y?: string;
  alg: string;
  use: 'sig';
  kid: string;
}

/** Hardware-backed asymmetric signing capability port (`SIGN_VERIFY`, ECDSA P-256 / ES256; RFC-003 §2.7). */
export interface AsymmetricSignerPort {
  readonly signingKeyId: string;
  signBytes(payload: Buffer): Promise<Buffer>;
  verifyBytes(payload: Buffer, signature: Buffer, kid?: string): Promise<boolean>;
  getPublicJwk(): Promise<PublicJwk>;
  getPublicJwks?(): Promise<PublicJwk[]>;
}

/** Hardware-backed symmetric envelope-encryption capability port (`ENCRYPT_DECRYPT`; RFC-003 §2.7). */
export interface EnvelopeCipherPort {
  readonly vaultKeyId: string;
  encryptSecret(plaintext: string): Promise<string>;
  decryptSecret(ciphertext: string): Promise<string>;
}

/** Composite provider-agnostic cryptographic KMS capability port (RFC-003 §2.7). */
export interface CryptographicKmsPort extends AsymmetricSignerPort, EnvelopeCipherPort {}
