import crypto from 'node:crypto';
import type { PublicJwk } from '#src/crypto/kmsSigner';

const P256_COORDINATE_BYTES = 32;

function trimLeadingZeroes(bytes: Buffer): Buffer {
  let offset = 0;
  while (offset < bytes.length - 1 && bytes[offset] === 0x00) {
    offset += 1;
  }

  return bytes.subarray(offset);
}

function encodeDerInteger(value: Buffer): Buffer {
  const trimmed = trimLeadingZeroes(value);
  const needsSignByte = (trimmed[0] ?? 0) >= 0x80;
  const body = needsSignByte ? Buffer.concat([Buffer.from([0x00]), trimmed]) : trimmed;

  return Buffer.concat([Buffer.from([0x02, body.length]), body]);
}

function padCoordinate(value: Buffer): Buffer {
  const trimmed = trimLeadingZeroes(value);
  if (trimmed.length > P256_COORDINATE_BYTES) {
    throw new Error(`ECDSA P-256 coordinate exceeds ${P256_COORDINATE_BYTES} bytes.`);
  }

  const out = Buffer.alloc(P256_COORDINATE_BYTES);
  trimmed.copy(out, P256_COORDINATE_BYTES - trimmed.length);

  return out;
}

/**
 * Converts an ASN.1 DER ECDSA signature returned by AWS KMS (`ECDSA_SHA_256`) into
 * a fixed 64-byte IEEE-P1363 `r || s` signature required by RFC 7515 `ES256` JWTs.
 */
export function derToIeeeP1363(derSignature: Buffer): Buffer {
  if (derSignature.length < 8 || derSignature[0] !== 0x30) {
    throw new Error('Invalid ASN.1 DER ECDSA signature header.');
  }

  let cursor = 2;
  if ((derSignature[1] ?? 0) & 0x80) {
    cursor += (derSignature[1] ?? 0) & 0x7f;
  }

  if (derSignature[cursor] !== 0x02) {
    throw new Error('Invalid ASN.1 DER signature: missing r integer tag.');
  }

  const rLen = derSignature[cursor + 1] ?? 0;
  const rStart = cursor + 2;
  const rEnd = rStart + rLen;
  const r = padCoordinate(derSignature.subarray(rStart, rEnd));

  if (derSignature[rEnd] !== 0x02) {
    throw new Error('Invalid ASN.1 DER signature: missing s integer tag.');
  }

  const sLen = derSignature[rEnd + 1] ?? 0;
  const sStart = rEnd + 2;
  const s = padCoordinate(derSignature.subarray(sStart, sStart + sLen));

  return Buffer.concat([r, s]);
}

/**
 * Converts a 64-byte IEEE-P1363 `ES256` signature back to ASN.1 DER for AWS KMS `Verify`.
 */
export function ieeeP1363ToDer(rawSignature: Buffer): Buffer {
  if (rawSignature.length !== P256_COORDINATE_BYTES * 2) {
    throw new Error(`Expected ${P256_COORDINATE_BYTES * 2}-byte IEEE-P1363 signature.`);
  }

  const rDer = encodeDerInteger(rawSignature.subarray(0, P256_COORDINATE_BYTES));
  const sDer = encodeDerInteger(rawSignature.subarray(P256_COORDINATE_BYTES));
  const seqBody = Buffer.concat([rDer, sDer]);

  return Buffer.concat([Buffer.from([0x30, seqBody.length]), seqBody]);
}

/**
 * Converts an SPKI DER public key returned by AWS KMS `GetPublicKey` into an `ES256` JWK.
 */
export function spkiDerToPublicJwk(spkiDer: Buffer, kid: string): PublicJwk {
  const keyObj = crypto.createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });
  const exported = keyObj.export({ format: 'jwk' });

  return {
    kty: typeof exported.kty === 'string' ? exported.kty : 'EC',
    ...(typeof exported.crv === 'string' ? { crv: exported.crv } : { crv: 'P-256' }),
    ...(typeof exported.x === 'string' ? { x: exported.x } : {}),
    ...(typeof exported.y === 'string' ? { y: exported.y } : {}),
    alg: 'ES256',
    use: 'sig',
    kid,
  };
}
