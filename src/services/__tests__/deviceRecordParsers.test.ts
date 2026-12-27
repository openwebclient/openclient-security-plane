import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseDeviceCodeLink,
  parseEntitlementsRecord,
  parseStoredDeviceRecord,
  parseStoredTokenFamily,
} from '../deviceRecordParsers.ts';

describe('deviceRecordParsers', () => {
  it('should validate entitlements, device-code links, device records, and token families', () => {
    assert.equal(parseEntitlementsRecord(null), null);
    assert.deepEqual(
      parseEntitlementsRecord({ isPremium: true, maxConcurrentStreams: 2, maxMaturityRating: 'PG', countryCode: 'US' }),
      { isPremium: true, maxConcurrentStreams: 2, maxMaturityRating: 'PG', countryCode: 'US' },
    );

    assert.equal(parseDeviceCodeLink({ pk: 'p', sk: 's', deviceCode: 'dc-1' })?.deviceCode, 'dc-1');
    assert.equal(parseStoredDeviceRecord({ pk: 'p', sk: 's' }), null);
    assert.equal(parseStoredTokenFamily({ pk: 'p', sk: 's' }), null);
  });
});
