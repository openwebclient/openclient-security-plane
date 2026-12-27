import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { UpstreamOAuthError } from '../UpstreamOAuthError.ts';

describe('UpstreamOAuthError', () => {
  it('should preserve upstream HTTP status and provider error code', () => {
    const err = new UpstreamOAuthError(429, 'rate_limited', 'Too many requests');

    assert.ok(err instanceof Error);
    assert.equal(err.name, 'UpstreamOAuthError');
    assert.equal(err.statusCode, 429);
    assert.equal(err.providerCode, 'rate_limited');
  });
});
