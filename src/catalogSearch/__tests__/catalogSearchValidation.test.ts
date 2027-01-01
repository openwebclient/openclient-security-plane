import assert from 'node:assert/strict';
import test from 'node:test';
import { CatalogSearchError } from '../CatalogSearchError.ts';
import { normalizeCatalogItemInput, validateSearchQuery } from '../catalogSearchValidation.ts';

test('catalogSearchValidation: normalizes valid item and rejects out-of-range fields', () => {
  const item = normalizeCatalogItemInput(
    {
      tenantId: 'tenant-a',
      itemId: 'movie-1',
      mediaType: 'movie',
      defaultLocale: 'en_us',
      localized: {
        'en-US': { title: ' Dune ', synopsis: ' Desert planet ', genres: ['sci-fi'], tags: ['imax'] },
      },
      releaseYear: 2021,
      maturityRating: 'PG-13',
      durationSeconds: 9300,
      popularityScore: 98.123456,
    },
    1_767_225_600,
  );

  assert.equal(item.defaultLocale, 'en-US');
  assert.equal(item.localized['en-US']?.title, 'Dune');
  assert.equal(item.popularityScore, 98.1235);
  assert.equal(item.availabilityStatus, 'published');

  assert.throws(
    () =>
      normalizeCatalogItemInput(
        {
          tenantId: 'tenant-a',
          itemId: 'movie-2',
          mediaType: 'movie',
          defaultLocale: 'en-US',
          localized: { 'en-US': { title: 'Bad', synopsis: '', genres: [], tags: [] } },
          releaseYear: 1700,
          maturityRating: 'PG',
          durationSeconds: 100,
          popularityScore: 10,
        },
        1_767_225_600,
      ),
    (err: unknown) => err instanceof CatalogSearchError && err.catalogSearchCode === 'INVALID_CATALOG_INPUT',
  );
});

test('catalogSearchValidation: validates search query bounds and defaults', () => {
  const validated = validateSearchQuery({ tenantId: 'tenant-a', query: '  dune  ' });
  assert.equal(validated.sortBy, 'relevance');
  assert.equal(validated.limit, 20);
  assert.equal(validated.locale, 'en-US');

  assert.throws(
    () => validateSearchQuery({ tenantId: 'tenant-a', limit: 500 }),
    (err: unknown) => err instanceof CatalogSearchError && err.catalogSearchCode === 'INVALID_CATALOG_INPUT',
  );

  assert.throws(
    () => validateSearchQuery({ tenantId: 'tenant-a', minReleaseYear: 2025, maxReleaseYear: 2020 }),
    (err: unknown) => err instanceof CatalogSearchError && err.catalogSearchCode === 'INVALID_CATALOG_INPUT',
  );
});
