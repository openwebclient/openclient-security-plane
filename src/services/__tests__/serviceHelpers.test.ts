import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BEX_CODES } from '#src/constants/security';
import { BusinessRestrictionError, UpstreamOAuthError } from '#src/errors/index';
import { mockUserEntitlements } from '#src/__fixtures__/index';
import {
  assertPlaybackPolicy,
  evaluatePlaybackPolicyGates,
  isCorruptTokenError,
  isInsufficientScopeError,
  isRateLimitedError,
} from '../serviceHelpers.ts';

describe('serviceHelpers', () => {
  it('should classify UpstreamOAuthError buckets deterministically', () => {
    assert.equal(isCorruptTokenError(new UpstreamOAuthError(400, 'invalid_grant', 'revoked')), true);
    assert.equal(isInsufficientScopeError(new UpstreamOAuthError(403, 'insufficient_scope', 'missing')), true);
    assert.equal(isRateLimitedError(new UpstreamOAuthError(429, 'rate_limited', 'slow down')), true);
    assert.equal(isRateLimitedError(new Error('other')), false);
  });

  it('should evaluate playback policy gates and invoke onBlock before throwing BusinessRestrictionError', () => {
    const blocked: string[] = [];
    const ent = mockUserEntitlements({ isPremium: false, maxMaturityRating: 'PG', countryCode: 'CA' });

    assert.equal(
      evaluatePlaybackPolicyGates({ accessToken: 't', mediaId: 'm', requiresPremium: true }, ent)?.code,
      BEX_CODES.PREMIUM_REQUIRED,
    );

    assert.throws(
      () => assertPlaybackPolicy({ accessToken: 't', mediaId: 'm', allowedCountries: ['US'] }, ent, (r) => blocked.push(r)),
      (err) => err instanceof BusinessRestrictionError && err.errorCode === BEX_CODES.GEO_LOCATION,
    );
    assert.deepEqual(blocked, [BEX_CODES.GEO_LOCATION]);

    assert.equal(
      evaluatePlaybackPolicyGates(
        { accessToken: 't', mediaId: 'm', deviceClass: 'mobile', allowedDeviceClasses: ['tv'] },
        ent,
      )?.code,
      BEX_CODES.DEVICE_NOT_ENTITLED,
    );
  });
});
