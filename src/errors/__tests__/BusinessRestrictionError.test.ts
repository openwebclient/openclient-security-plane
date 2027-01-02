import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BusinessRestrictionError } from '../BusinessRestrictionError.ts';
import { SecurityDomainError } from '../SecurityDomainError.ts';

describe('BusinessRestrictionError', () => {
  it('should extend SecurityDomainError with Business Restriction errorType and default 403 status', () => {
    const err = new BusinessRestrictionError('BEX-GEO-LOCATION', 'Blocked in territory');

    assert.ok(err instanceof SecurityDomainError);
    assert.equal(err.name, 'BusinessRestrictionError');
    assert.equal(err.errorType, 'Business Restriction');
    assert.equal(err.errorCode, 'BEX-GEO-LOCATION');
    assert.equal(err.statusCode, 403);
  });

  it('derives httpStatus and defaultMessage from BEX_ERROR_REGISTRY', () => {
    const err = new BusinessRestrictionError('BEX-STREAM-LIMIT-REACHED');

    assert.equal(err.statusCode, 429);
    assert.equal(err.message, 'Concurrent stream limit reached.');
  });
});
