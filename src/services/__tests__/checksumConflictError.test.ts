import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ChecksumConflictError } from '../checksumConflictError.ts';

describe('ChecksumConflictError', () => {
  it('should carry 409 statusCode and currentChecksum', () => {
    const err = new ChecksumConflictError('chan-1', 'abc', 'def');

    assert.equal(err.name, 'ChecksumConflictError');
    assert.equal(err.statusCode, 409);
    assert.equal(err.currentChecksum, 'def');
    assert.match(err.message, /chan-1/);
  });
});
