import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SecurityDomainError } from '../SecurityDomainError.ts';

describe('SecurityDomainError', () => {
  it('should preserve HTTP status, machine errorCode, and errorType', () => {
    const err = new SecurityDomainError('Unauthorized', 'INVALID_TOKEN', 'Bad token', 401);

    assert.ok(err instanceof Error);
    assert.equal(err.name, 'SecurityDomainError');
    assert.equal(err.errorType, 'Unauthorized');
    assert.equal(err.errorCode, 'INVALID_TOKEN');
    assert.equal(err.statusCode, 401);
  });
});
