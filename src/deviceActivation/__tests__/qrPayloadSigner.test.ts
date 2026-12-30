import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLocalKmsCryptoProvider } from '#src/crypto/kmsSigner';
import {
  DEVICE_ACTIVATION_SCHEMA_VERSION,
  signQrActivationPayload,
  verifyQrActivationPayload,
  type QrActivationPayload,
} from '../index.ts';

describe('qrPayloadSigner', () => {
  const payload: QrActivationPayload = {
    schemaVersion: DEVICE_ACTIVATION_SCHEMA_VERSION,
    challengeId: 'ch-qr-1',
    deviceId: 'tv-qr-1',
    userCode: 'XYZ-789',
    nonce: 'nonce-123',
    fingerprintHash: 'fp-hash-1',
    issuedAtEpochSec: 1000,
    expiresAtEpochSec: 1300,
    verificationUri: 'https://app.example/activate?user_code=XYZ-789',
  };

  it('signs and verifies a valid QR activation payload', async () => {
    const kms = createLocalKmsCryptoProvider();
    const signed = await signQrActivationPayload(payload, kms);

    assert.equal(signed.schemaVersion, '1.0.0');
    assert.equal(signed.alg, 'ES256');
    const result = await verifyQrActivationPayload(signed, kms, 1100);
    assert.equal(result.valid, true);
    assert.equal(result.payload?.challengeId, 'ch-qr-1');
  });

  it('rejects expired, tampered, or wrong-key QR payloads', async () => {
    const kms = createLocalKmsCryptoProvider();
    const otherKms = createLocalKmsCryptoProvider('alias/other-key');
    const signed = await signQrActivationPayload(payload, kms);

    const expired = await verifyQrActivationPayload(signed, kms, 1300);
    assert.equal(expired.valid, false);
    assert.equal(expired.reason, 'QR_TOKEN_EXPIRED');

    const tampered = { ...signed, payload: { ...signed.payload, userCode: 'HACKED' } };
    const canonicalMismatch = await verifyQrActivationPayload(tampered, kms, 1100);
    assert.equal(canonicalMismatch.valid, false);
    assert.equal(canonicalMismatch.reason, 'CANONICAL_PAYLOAD_MISMATCH');

    const wrongKey = await verifyQrActivationPayload(signed, otherKms, 1100);
    assert.equal(wrongKey.valid, false);
    assert.equal(wrongKey.reason, 'INVALID_QR_SIGNATURE');
  });
});
