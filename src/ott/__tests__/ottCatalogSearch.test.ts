import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_OTT_CATALOG } from '../ottCatalogFixtures.ts';
import {
  buildSeasonsForSeries,
  filterAndPaginateCatalog,
  findSimilarCatalogItems,
  listLiveSchedule,
  searchCatalogItems,
} from '../ottCatalogSearch.ts';

describe('ottCatalogSearch', () => {
  it('should filter, sort, search, and match similar OTT catalog entries', () => {
    const anime = filterAndPaginateCatalog(DEFAULT_OTT_CATALOG, { genre: 'anime', sortBy: 'title' });
    assert.ok(anime.total >= 2);
    assert.equal(anime.items[0]?.title, 'Sintel (Open Fantasy Short)');

    assert.equal(searchCatalogItems(DEFAULT_OTT_CATALOG, 'sintel')[0]?.id, 'ott-sintel-03');
    assert.equal(searchCatalogItems(DEFAULT_OTT_CATALOG, '').length, DEFAULT_OTT_CATALOG.length);
    assert.ok(findSimilarCatalogItems(DEFAULT_OTT_CATALOG, 'ott-anime-02').length >= 1);
    assert.equal(buildSeasonsForSeries('s-1').length, 1);
    assert.equal(listLiveSchedule().length, 1);
  });
});
