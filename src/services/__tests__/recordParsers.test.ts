import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseAccessTokenClaims,
  parseDeviceCodeLink,
  parseStoredDeviceRecord,
  parseStoredLeaseRecord,
  parseStoredTokenFamily,
  parseStoredVaultRecord,
} from '../recordParsers.ts';

describe('recordParsers', () => {
  it('should return null for malformed records and validate typed domain records cleanly', () => {
    assert.equal(parseDeviceCodeLink(null), null);
    assert.equal(parseDeviceCodeLink({ pk: 'p', sk: 's', deviceCode: 'dc-1' })?.deviceCode, 'dc-1');

    assert.equal(parseStoredDeviceRecord({ pk: 'p', sk: 's' }), null);
    assert.equal(
      parseStoredDeviceRecord({
        pk: 'p', sk: 's', deviceCode: 'dc', userCode: 'ABC-123',
        verificationUri: 'https://v', verificationUriComplete: 'https://v?u=1',
        deviceId: 'tv-1', clientClass: 'smart-tv', status: 'PENDING',
        expiresAtEpochSec: 100, intervalSec: 5,
      })?.deviceId,
      'tv-1',
    );

    assert.equal(parseStoredTokenFamily({ pk: 'p', sk: 's' }), null);
    assert.equal(parseAccessTokenClaims({ sub: 'u1' }), null);
    assert.equal(
      parseAccessTokenClaims({
        sub: 'u1',
        deviceId: 'd1',
        entitlements: { isPremium: true, maxConcurrentStreams: 2, maxMaturityRating: 'PG', countryCode: 'US' },
      })?.sub,
      'u1',
    );

    assert.equal(parseStoredLeaseRecord({ pk: 'p', sk: 's', leaseId: 'l1', userId: 'u1', deviceId: 'd1', mediaId: 'm1' })?.leaseId, 'l1');
    assert.equal(parseStoredVaultRecord({ pk: 'p', sk: 's', userId: 'u1', provider: 'trakt', scope: 's', expiresAtEpochSec: 10, encryptedPayload: 'enc' })?.provider, 'trakt');
  });
});
