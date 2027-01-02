import assert from 'node:assert/strict';
import test from 'node:test';
import { CatalogSearchError } from '../CatalogSearchError.ts';
import { normalizeLocaleTag, normalizeLocalizedMap, resolveLocalizedFields } from '../catalogSearchLocale.ts';

test('catalogSearchLocale: normalizes BCP-47 tags and rejects malformed tags', () => {
  assert.equal(normalizeLocaleTag('en_us'), 'en-US');
  assert.equal(normalizeLocaleTag('FR-ca'), 'fr-CA');
  assert.equal(normalizeLocaleTag('zh_hant_tw'), 'zh-Hant-TW');

  assert.throws(
    () => normalizeLocaleTag('invalid!locale'),
    (err: unknown) =>
      err instanceof CatalogSearchError &&
      err.catalogSearchCode === 'INVALID_CATALOG_LOCALE' &&
      err.statusCode === 400,
  );
  assert.throws(
    () => resolveLocalizedFields({}, 'en-US', 'en-US'),
    (err: unknown) =>
      err instanceof CatalogSearchError &&
      err.catalogSearchCode === 'INVALID_CATALOG_LOCALE' &&
      err.statusCode === 400,
  );
});

test('catalogSearchLocale: preserves all locales on round-trip and resolves with prefix fallback', () => {
  const normalized = normalizeLocalizedMap(
    {
      en_us: { title: 'The Matrix', synopsis: 'Sci-fi classic', genres: ['sci-fi'], tags: ['hdr'] },
      fr_fr: { title: 'La Matrice', synopsis: 'Classique', genres: ['science-fiction'], tags: ['hdr'] },
    },
    'en-US',
  );

  assert.equal(normalized['en-US']?.title, 'The Matrix');
  assert.equal(normalized['fr-FR']?.title, 'La Matrice');

  const exact = resolveLocalizedFields(normalized, 'fr-FR', 'en-US');
  assert.equal(exact.resolvedLocale, 'fr-FR');
  assert.equal(exact.fields.title, 'La Matrice');

  const prefix = resolveLocalizedFields(normalized, 'fr-CA', 'en-US');
  assert.equal(prefix.resolvedLocale, 'fr-FR');
  assert.equal(prefix.fields.title, 'La Matrice');

  const fallback = resolveLocalizedFields(normalized, 'ja-JP', 'en-US');
  assert.equal(fallback.resolvedLocale, 'en-US');
  assert.equal(fallback.fields.title, 'The Matrix');
});
