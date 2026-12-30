import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SecurityDomainError } from '#src/errors/index';
import {
  canonicalizeQrPayload,
  constantTimeEqual,
  DEVICE_ACTIVATION_SCHEMA_VERSION,
  generateActivationSecret,
  hashIpAddress,
  normalizeAndHashFingerprint,
} from '../index.ts';

describe('activationCrypto', () => {
  it('generates distinct cryptographically random activation secrets', () => {
    const a = generateActivationSecret(24);
    const b = generateActivationSecret(24);
    assert.notEqual(a, b);
    assert.ok(a.length >= 32);
  });

  it('performs constant-time comparison for equal and unequal strings', () => {
    assert.equal(constantTimeEqual('abc-123', 'abc-123'), true);
    assert.equal(constantTimeEqual('abc-123', 'abc-124'), false);
    assert.equal(constantTimeEqual('short', 'longer-string'), false);
  });

  it('deterministically normalizes and hashes device fingerprints regardless of key order or whitespace', () => {
    const first = normalizeAndHashFingerprint({ UserAgent: '  SmartTV/1.0  ', OS: 'Tizen 8', unused: undefined });
    const second = normalizeAndHashFingerprint({ os: 'tizen 8', useragent: 'smarttv/1.0' });
    assert.equal(first.fingerprintHash, second.fingerprintHash);
    assert.equal(first.algorithm, 'sha256');
    assert.deepEqual(first.normalizedKeys, ['os', 'useragent']);

    const rawHash = normalizeAndHashFingerprint('  tv-model-x1  ');
    assert.equal(rawHash.fingerprintHash.length, 64);
  });

  it('rejects empty or oversized fingerprints with SecurityDomainError', () => {
    assert.throws(() => normalizeAndHashFingerprint('   '), SecurityDomainError);
    assert.throws(() => normalizeAndHashFingerprint({}), SecurityDomainError);
    assert.throws(() => normalizeAndHashFingerprint('x'.repeat(600)), SecurityDomainError);
  });

  it('hashes IP addresses and canonicalizes QR payloads deterministically', () => {
    assert.equal(hashIpAddress(' 192.0.2.1 '), hashIpAddress('192.0.2.1'));
    const canonical = canonicalizeQrPayload({
      schemaVersion: DEVICE_ACTIVATION_SCHEMA_VERSION,
      challengeId: 'ch-1',
      deviceId: 'tv-1',
      userCode: 'ABC-234',
      nonce: 'n-1',
      issuedAtEpochSec: 100,
      expiresAtEpochSec: 400,
      verificationUri: 'https://app.example/activate?user_code=ABC-234',
    });
    assert.ok(canonical.includes('"challengeId":"ch-1"'));
    assert.ok(canonical.includes('"schemaVersion":"1.0.0"'));
  });
});
