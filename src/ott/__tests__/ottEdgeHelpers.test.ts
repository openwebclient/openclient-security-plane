import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  extractCatalogItem,
  extractItemId,
  extractOttProfile,
  extractRefreshAccountId,
  normalizeOttProfileInput,
} from '../ottEdgeHelpers.ts';

describe('ottEdgeHelpers', () => {
  it('should validate and extract typed OTT records from raw DynamoDB rows', () => {
    assert.equal(extractRefreshAccountId(null), null);
    assert.equal(extractRefreshAccountId({ pk: 'p', sk: 's', accountId: 'acct-1' }), 'acct-1');

    assert.equal(extractOttProfile({ pk: 'p', sk: 's', profile: 'bad' }), null);
    assert.deepEqual(
      extractOttProfile({ pk: 'p', sk: 's', profile: { id: 'p1', name: 'Main', maturity: 'TV-MA', active: true } }),
      { id: 'p1', name: 'Main', maturity: 'TV-MA', active: true },
    );

    const normalized = normalizeOttProfileInput({ name: 'Kids' });
    assert.ok(normalized.id.startsWith('prof-'));
    assert.equal(normalized.name, 'Kids');
    assert.equal(normalized.maturity, 'TV-14');

    assert.equal(extractItemId({ pk: 'p', sk: 's', itemId: 'ott-1' }), 'ott-1');
    assert.equal(extractCatalogItem({ pk: 'p', sk: 's', item: { id: 'm1', streamUrl: 'https://cdn/x.m3u8' } })?.id, 'm1');
  });
});
