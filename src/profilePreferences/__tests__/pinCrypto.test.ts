import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashProfilePin, verifyProfilePinHash } from '../pinCrypto.ts';

describe('pinCrypto', () => {
  it('hashes PIN with unique random salt and verifies in constant time', () => {
    const first = hashProfilePin('1234');
    const second = hashProfilePin('1234');

    assert.notEqual(first.pinSalt, second.pinSalt);
    assert.notEqual(first.pinHash, second.pinHash);
    assert.equal(verifyProfilePinHash('1234', first.pinSalt, first.pinHash), true);
    assert.equal(verifyProfilePinHash('9999', first.pinSalt, first.pinHash), false);
    assert.equal(verifyProfilePinHash('1234', first.pinSalt, 'deadbeef'), false);
  });
});
