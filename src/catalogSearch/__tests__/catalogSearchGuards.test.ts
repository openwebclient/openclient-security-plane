import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isCatalogAvailabilityStatus,
  isCatalogErrorCode,
  isCatalogItemInput,
  isCatalogMediaType,
  isCatalogSearchQuery,
  isCatalogSearchSortField,
  isCatalogSortOrder,
  isLocalizedCatalogFields,
} from '../catalogSearchGuards.ts';

test('catalogSearchGuards: enum guards accept canonical values and reject invalid values', () => {
  assert.equal(isCatalogMediaType('movie'), true);
  assert.equal(isCatalogMediaType('podcast'), false);

  assert.equal(isCatalogAvailabilityStatus('published'), true);
  assert.equal(isCatalogAvailabilityStatus('deleted'), false);

  assert.equal(isCatalogSearchSortField('relevance'), true);
  assert.equal(isCatalogSearchSortField('random'), false);

  assert.equal(isCatalogSortOrder('asc'), true);
  assert.equal(isCatalogSortOrder('up'), false);

  assert.equal(isCatalogErrorCode('INVALID_SEARCH_CURSOR'), true);
  assert.equal(isCatalogErrorCode('UNKNOWN'), false);
});

test('catalogSearchGuards: payload guards validate CatalogItemInput and CatalogSearchQuery', () => {
  const validFields = { title: 'Inception', synopsis: 'Dream heist', genres: ['sci-fi'], tags: ['4k'] };
  assert.equal(isLocalizedCatalogFields(validFields), true);
  assert.equal(isLocalizedCatalogFields({ title: '', synopsis: '', genres: [], tags: [] }), false);

  const validItem = {
    tenantId: 'tenant-1',
    itemId: 'item-1',
    mediaType: 'movie',
    defaultLocale: 'en-US',
    localized: { 'en-US': validFields },
    releaseYear: 2010,
    maturityRating: 'PG-13',
    durationSeconds: 8880,
    popularityScore: 95.5,
  };
  assert.equal(isCatalogItemInput(validItem), true);
  assert.equal(isCatalogItemInput({ ...validItem, localized: {} }), false);

  assert.equal(isCatalogSearchQuery({ tenantId: 'tenant-1', sortBy: 'popularity' }), true);
  assert.equal(isCatalogSearchQuery({ tenantId: 'tenant-1', sortBy: 'invalid' }), false);
});
