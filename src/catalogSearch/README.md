# Catalog & Search Facade (`src/catalogSearch`)

Normalized content model, DynamoDB GSI projection adapter, deterministic cursor pagination, ETag 304 caching, and BCP-47 locale-aware field resolution.

## Public API

- `CatalogSearchService`: `upsertItem`, `getItem`, `deleteItem`, `search`
- `DynamoCatalogSearchStore`: `CatalogSearchBackendPort` adapter over `DynamoDocumentStore` (`CATALOG#<tenantId>` / `ITEM#<itemId>`)
- `runCatalogSearchCli(argv, stdinJson?)`: deterministic CLI entry point
- `CATALOG_ITEM_INPUT_SCHEMA` / `CATALOG_SEARCH_QUERY_SCHEMA`: Draft 2020-12 JSON Schemas

## Defaults & Precedence

- `locale`: defaults to `en-US`; resolves exact match -> language prefix -> `item.defaultLocale` -> first available locale.
- `sortBy`: defaults to `relevance` when `query` is non-empty, otherwise `popularity`; tie-broken deterministically by `itemId`.
- `limit`: defaults to `20`, bounded to `[1, 100]`.
- `ifNoneMatch`: supports exact, weak (`W/`), comma-separated, and `*` ETags, returning `notModified: true` with empty `items`.

## CLI Example

```bash
node --input-type=module -e "import { runCatalogSearchCli } from './src/catalogSearch/cli.ts'; ..."
```
