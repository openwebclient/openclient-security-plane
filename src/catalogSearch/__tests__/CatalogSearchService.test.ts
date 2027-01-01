import assert from 'node:assert/strict';
import test from 'node:test';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import { CatalogSearchError } from '../CatalogSearchError.ts';
import { CatalogSearchService } from '../CatalogSearchService.ts';
import { DynamoCatalogSearchStore } from '../DynamoCatalogSearchStore.ts';

function createService() {
  let now = 1_767_225_600;
  const audits: unknown[] = [];
  const backend = new DynamoCatalogSearchStore(createInMemoryDynamoStore(() => now));
  const service = new CatalogSearchService(backend, () => now, (rec) => audits.push(rec));
  return { service, audits, advance: (sec: number) => { now += sec; } };
}

test('CatalogSearchService: upserts, paginates deterministically with cursor, and caches via ETag', async () => {
  const { service } = createService();

  for (let i = 1; i <= 5; i += 1) {
    await service.upsertItem({
      tenantId: 'tenant-1',
      itemId: `item-${i}`,
      mediaType: 'movie',
      defaultLocale: 'en-US',
      localized: {
        'en-US': { title: `Space Odyssey ${i}`, synopsis: 'Deep space journey', genres: ['sci-fi'], tags: ['4k'] },
        'es-ES': { title: `Odisea Espacial ${i}`, synopsis: 'Viaje espacial', genres: ['ciencia-ficcion'], tags: ['4k'] },
      },
      releaseYear: 2020 + i,
      maturityRating: 'PG-13',
      durationSeconds: 7200,
      popularityScore: i * 10,
    });
  }

  const page1 = await service.search({ tenantId: 'tenant-1', query: 'Odisea', locale: 'es-ES', limit: 2 });
  assert.equal(page1.notModified, false);
  assert.equal(page1.totalMatches, 5);
  assert.equal(page1.items.length, 2);
  assert.equal(page1.items[0]?.resolvedLocale, 'es-ES');
  assert.ok(page1.nextCursor);

  const cachedPage1 = await service.search({
    tenantId: 'tenant-1',
    query: 'Odisea',
    locale: 'es-ES',
    limit: 2,
    ifNoneMatch: page1.etag,
  });
  assert.equal(cachedPage1.notModified, true);
  assert.equal(cachedPage1.items.length, 0);

  const page2 = await service.search({
    tenantId: 'tenant-1',
    query: 'Odisea',
    locale: 'es-ES',
    limit: 2,
    cursor: page1.nextCursor,
  });
  assert.equal(page2.items.length, 2);
  assert.ok(page2.nextCursor);

  const page3 = await service.search({
    tenantId: 'tenant-1',
    query: 'Odisea',
    locale: 'es-ES',
    limit: 2,
    cursor: page2.nextCursor,
  });
  assert.equal(page3.items.length, 1);
  assert.equal(page3.nextCursor, undefined);

  const allIds = [...page1.items, ...page2.items, ...page3.items].map((i) => i.itemId);
  assert.equal(new Set(allIds).size, 5);
});

test('CatalogSearchService: getItem supports ETag 304, locale round-trip, and 404 after delete', async () => {
  const { service, audits } = createService();
  await service.upsertItem({
    tenantId: 'tenant-1',
    itemId: 'item-a',
    mediaType: 'series',
    defaultLocale: 'en-US',
    localized: {
      'en-US': { title: 'Andor', synopsis: 'Rebellion', genres: ['drama'], tags: ['hdr'] },
      'fr-FR': { title: 'Andor FR', synopsis: 'Rébellion', genres: ['drame'], tags: ['hdr'] },
    },
    releaseYear: 2022,
    maturityRating: 'TV-14',
    durationSeconds: 3000,
    popularityScore: 99,
  });

  const fetched = await service.getItem('tenant-1', 'item-a', { locale: 'fr-FR' });
  assert.equal(fetched.notModified, false);
  assert.equal(fetched.resolvedView?.title, 'Andor FR');
  assert.equal(fetched.item?.localized['en-US']?.title, 'Andor');

  const notModified = await service.getItem('tenant-1', 'item-a', { locale: 'fr-FR', ifNoneMatch: fetched.etag });
  assert.equal(notModified.notModified, true);
  assert.equal(notModified.item, undefined);

  const deleted = await service.deleteItem('tenant-1', 'item-a');
  assert.equal(deleted.deleted, true);
  assert.equal(audits.length, 2);

  await assert.rejects(
    () => service.getItem('tenant-1', 'item-a'),
    (err: unknown) => err instanceof CatalogSearchError && err.statusCode === 404,
  );
});
