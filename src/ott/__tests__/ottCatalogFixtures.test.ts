import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_OTT_CATALOG, DEFAULT_OTT_LIVE_CHANNELS } from '../ottCatalogFixtures.ts';

describe('ottCatalogFixtures', () => {
  it('should define non-empty catalog items and live channels with valid HTTPS stream URLs', () => {
    assert.ok(DEFAULT_OTT_CATALOG.length >= 3);
    assert.ok(DEFAULT_OTT_LIVE_CHANNELS.length >= 1);

    const ids = new Set(DEFAULT_OTT_CATALOG.map((item) => item.id));
    assert.equal(ids.size, DEFAULT_OTT_CATALOG.length);

    for (const item of DEFAULT_OTT_CATALOG) {
      assert.ok(item.streamUrl.startsWith('https://'));
      assert.ok(item.genres.length > 0);
    }
  });
});
