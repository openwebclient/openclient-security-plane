import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import { DEFAULT_OTT_CATALOG } from '../ottCatalogFixtures.ts';
import {
  buildSeasonsForSeries,
  clearProfileWatchHistory,
  createProfileCustomList,
  deleteAccountProfile,
  filterAndPaginateCatalog,
  findSimilarCatalogItems,
  listLiveSchedule,
  listProfileCustomLists,
  searchCatalogItems,
  setItemRating,
} from '../ottDiscoveryAndLists.ts';

describe('ottDiscoveryAndLists', () => {
  it('should filter, search, sort, and find similar catalog titles cleanly', () => {
    const anime = filterAndPaginateCatalog(DEFAULT_OTT_CATALOG, { genre: 'anime', sortBy: 'title' });
    assert.ok(anime.total >= 2);
    assert.equal(anime.items[0]?.title, 'Sintel (Open Fantasy Short)');

    assert.equal(searchCatalogItems(DEFAULT_OTT_CATALOG, 'sintel')[0]?.id, 'ott-sintel-03');
    assert.equal(searchCatalogItems(DEFAULT_OTT_CATALOG, '').length, DEFAULT_OTT_CATALOG.length);
    assert.ok(findSimilarCatalogItems(DEFAULT_OTT_CATALOG, 'ott-anime-02').length >= 1);
    assert.equal(buildSeasonsForSeries('s-1').length, 1);
    assert.equal(listLiveSchedule().length, 1);
  });

  it('should persist ratings, custom lists, profile deletions, and watch-history clears in DynamoDB', async () => {
    const store = createInMemoryDynamoStore();
    await store.putItem({ pk: 'OTT_USER#a1', sk: 'PLAYHEAD#p1#m1', itemId: 'm1' });
    assert.equal(await clearProfileWatchHistory(store, 'a1', 'p1'), 1);

    const rated = await setItemRating(store, 'a1', 'p1', 'm1', 99);
    assert.equal(rated.rating, 5);

    const created = await createProfileCustomList(store, 'a1', 'p1', 'Sci-Fi Picks', ['ott-cosmos-01']);
    const lists = await listProfileCustomLists(store, 'a1', 'p1');
    assert.equal(lists.length, 1);
    assert.equal(lists[0]?.id, created.id);

    await store.putItem({ pk: 'OTT_USER#a1', sk: 'PROFILE#p2', profile: { id: 'p2', name: 'Guest', maturity: 'PG' } });
    await deleteAccountProfile(store, 'a1', 'p2');
    assert.equal(await store.getItem('OTT_USER#a1', 'PROFILE#p2'), null);
  });
});
