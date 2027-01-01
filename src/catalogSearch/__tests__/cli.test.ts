import assert from 'node:assert/strict';
import test from 'node:test';
import { runCatalogSearchCli } from '../cli.ts';

test('catalogSearch cli: prints help and executes deterministic stdin search', async () => {
  const help = await runCatalogSearchCli(['--help']);
  assert.equal(help.exitCode, 0);
  assert.match(help.stdout, /Usage: catalog-search/);

  const payload = JSON.stringify({
    items: [
      {
        tenantId: 'tenant-cli',
        itemId: 'item-1',
        mediaType: 'movie',
        defaultLocale: 'en-US',
        localized: {
          'en-US': { title: 'Solaris', synopsis: 'Orbital station', genres: ['sci-fi'], tags: ['classic'] },
        },
        releaseYear: 1972,
        maturityRating: 'PG',
        durationSeconds: 10020,
        popularityScore: 88,
      },
    ],
    query: { tenantId: 'tenant-cli', query: 'Solaris' },
  });

  const ok = await runCatalogSearchCli(['--locale', 'en-US'], payload);
  assert.equal(ok.exitCode, 0);
  const parsed = JSON.parse(ok.stdout) as { totalMatches: number; items: Array<{ title: string }> };
  assert.equal(parsed.totalMatches, 1);
  assert.equal(parsed.items[0]?.title, 'Solaris');
});

test('catalogSearch cli: fails closed with non-zero exit code on invalid input', async () => {
  const missing = await runCatalogSearchCli([]);
  assert.equal(missing.exitCode, 1);
  assert.match(missing.stderr, /INVALID_CATALOG_INPUT/);

  const invalid = await runCatalogSearchCli([], '{"bad":true}');
  assert.equal(invalid.exitCode, 1);
  assert.match(invalid.stderr, /INVALID_CATALOG_INPUT/);
});
