import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeCanonicalChecksum, isGoneError } from '../channelChecksum.ts';

describe('channelChecksum', () => {
  it('should compute identical SHA-256 checksums regardless of object key order', () => {
    assert.equal(
      computeCanonicalChecksum({ b: 2, nested: { z: true, a: 1 }, a: [1, 2] }),
      computeCanonicalChecksum({ a: [1, 2], nested: { a: 1, z: true }, b: 2 }),
    );
  });

  it('should detect 410 and GoneException errors accurately', () => {
    assert.equal(isGoneError({ statusCode: 410 }), true);
    assert.equal(isGoneError({ code: 'GoneException' }), true);
    assert.equal(isGoneError({ statusCode: 500 }), false);
    assert.equal(isGoneError(null), false);
  });
});
