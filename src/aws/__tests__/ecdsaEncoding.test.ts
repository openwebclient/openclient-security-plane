import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { derToIeeeP1363, ieeeP1363ToDer, spkiDerToPublicJwk } from '../ecdsaEncoding.ts';

describe('ecdsaEncoding', () => {
  it('should round-trip real P-256 DER signatures through 64-byte IEEE-P1363 and verify cleanly', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const payload = Buffer.from('openclient-es256-jwt-signing-input', 'utf8');
    const derSig = crypto.sign('sha256', payload, { key: privateKey, dsaEncoding: 'der' });

    const ieee = derToIeeeP1363(derSig);
    assert.equal(ieee.length, 64);
    assert.equal(crypto.verify('sha256', payload, { key: publicKey, dsaEncoding: 'ieee-p1363' }, ieee), true);

    const rebuiltDer = ieeeP1363ToDer(ieee);
    assert.equal(crypto.verify('sha256', payload, { key: publicKey, dsaEncoding: 'der' }, rebuiltDer), true);

    const spkiDer = publicKey.export({ format: 'der', type: 'spki' });
    const jwk = spkiDerToPublicJwk(Buffer.from(spkiDer), 'kms-key-1');
    assert.equal(jwk.kty, 'EC');
    assert.equal(jwk.crv, 'P-256');
    assert.equal(jwk.alg, 'ES256');
    assert.equal(jwk.kid, 'kms-key-1');
    assert.ok(jwk.x && jwk.y);
  });

  it('should reject malformed DER headers and non-64-byte IEEE-P1363 inputs', () => {
    assert.throws(() => derToIeeeP1363(Buffer.from([0x01, 0x02])), /ASN\.1 DER/);
    assert.throws(() => ieeeP1363ToDer(Buffer.alloc(32)), /64-byte/);
  });
});
