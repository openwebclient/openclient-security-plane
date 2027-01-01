import assert from 'node:assert/strict';
import test from 'node:test';
import { CatalogSearchError } from '../CatalogSearchError.ts';
import {
  buildQueryFingerprint,
  computeCatalogETag,
  decodeSearchCursor,
  encodeSearchCursor,
  matchesIfNoneMatch,
} from '../catalogSearchPagination.ts';

test('catalogSearchPagination: encodes and decodes cursors bound to query fingerprint', () => {
  const fp = buildQueryFingerprint({ tenantId: 't1', queryText: 'matrix', limit: 10 });
  const cursor = encodeSearchCursor(fp, 20);
  assert.equal(decodeSearchCursor(cursor, fp), 20);

  const otherFp = buildQueryFingerprint({ tenantId: 't1', queryText: 'dune', limit: 10 });
  assert.throws(
    () => decodeSearchCursor(cursor, otherFp),
    (err: unknown) => err instanceof CatalogSearchError && err.catalogSearchCode === 'INVALID_SEARCH_CURSOR',
  );

  assert.throws(
    () => decodeSearchCursor('not-valid-json', fp),
    (err: unknown) => err instanceof CatalogSearchError && err.catalogSearchCode === 'INVALID_SEARCH_CURSOR',
  );
});

test('catalogSearchPagination: ETag matching supports strong, weak, comma-separated, and wildcard', () => {
  const etag = computeCatalogETag({ items: ['a', 'b'] });
  assert.equal(etag.startsWith('"') && etag.endsWith('"'), true);
  assert.equal(matchesIfNoneMatch(etag, etag), true);
  assert.equal(matchesIfNoneMatch(`W/${etag}`, etag), true);
  assert.equal(matchesIfNoneMatch(`"other", ${etag}`, etag), true);
  assert.equal(matchesIfNoneMatch('*', etag), true);
  assert.equal(matchesIfNoneMatch('"mismatch"', etag), false);
  assert.equal(matchesIfNoneMatch(undefined, etag), false);
});
