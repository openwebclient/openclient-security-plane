import { readFileSync } from 'node:fs';
import { SERVICE_CLI_FLAGS } from '#src/constants/index';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import { CatalogSearchError } from './CatalogSearchError.ts';
import { isCatalogItemInput, isCatalogSearchQuery } from './catalogSearchGuards.ts';
import { CatalogSearchService } from './CatalogSearchService.ts';
import { CATALOG_ERROR_CODES, type CatalogItemInput, type CatalogSearchQuery } from './catalogSearchTypes.ts';
import { DynamoCatalogSearchStore } from './DynamoCatalogSearchStore.ts';

/** Result returned by `runCatalogSearchCli` for deterministic testing and CLI execution. */
export interface CatalogSearchCliResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

interface CatalogCliPayload {
  readonly items?: readonly CatalogItemInput[];
  readonly query: CatalogSearchQuery;
}

function parseCliArgs(argv: readonly string[]): {
  readonly help: boolean;
  readonly inputPath?: string;
  readonly locale?: string;
  readonly ifNoneMatch?: string;
} {
  let help = false;
  let inputPath: string | undefined;
  let locale: string | undefined;
  let ifNoneMatch: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === SERVICE_CLI_FLAGS.HELP || arg === SERVICE_CLI_FLAGS.HELP_SHORT) help = true;
    else if (arg === SERVICE_CLI_FLAGS.INPUT && next) {
      inputPath = next;
      i += 1;
    } else if (arg === SERVICE_CLI_FLAGS.LOCALE && next) {
      locale = next;
      i += 1;
    } else if (arg === SERVICE_CLI_FLAGS.IF_NONE_MATCH && next) {
      ifNoneMatch = next;
      i += 1;
    }
  }

  return {
    help,
    ...(inputPath !== undefined ? { inputPath } : {}),
    ...(locale !== undefined ? { locale } : {}),
    ...(ifNoneMatch !== undefined ? { ifNoneMatch } : {}),
  };
}

/**
 * Executes the `catalog-search` CLI against a JSON payload (`{ items?, query }`)
 * and returns deterministic stdout/stderr and exit codes.
 */
export async function runCatalogSearchCli(
  argv: readonly string[],
  stdinJson?: string,
): Promise<CatalogSearchCliResult> {
  try {
    const parsed = parseCliArgs(argv);
    if (parsed.help) {
      return {
        exitCode: 0,
        stdout: 'Usage: catalog-search --input <file.json> [--locale <bcp47>] [--if-none-match <etag>]\n',
        stderr: '',
      };
    }

    const rawText = parsed.inputPath ? readFileSync(parsed.inputPath, 'utf8') : (stdinJson ?? '');
    if (rawText.trim().length === 0) {
      throw new CatalogSearchError(
        CATALOG_ERROR_CODES.INVALID_INPUT,
        'Provide JSON input via --input <path> or stdin.',
      );
    }

    const payload = JSON.parse(rawText) as unknown;
    if (
      typeof payload !== 'object' ||
      payload === null ||
      Array.isArray(payload) ||
      !isCatalogSearchQuery((payload as Record<string, unknown>)['query'])
    ) {
      throw new CatalogSearchError(
        CATALOG_ERROR_CODES.INVALID_INPUT,
        'Input JSON must be { items?: CatalogItemInput[], query: CatalogSearchQuery }.',
      );
    }

    const typed = payload as CatalogCliPayload;
    const store = new DynamoCatalogSearchStore(createInMemoryDynamoStore(() => 1_767_225_600));
    const service = new CatalogSearchService(store, () => 1_767_225_600, () => {});

    for (const item of typed.items ?? []) {
      if (!isCatalogItemInput(item)) {
        throw new CatalogSearchError(CATALOG_ERROR_CODES.INVALID_INPUT, 'Invalid item in items array.');
      }
      await service.upsertItem(item);
    }

    const response = await service.search({
      ...typed.query,
      ...(parsed.locale !== undefined ? { locale: parsed.locale } : {}),
      ...(parsed.ifNoneMatch !== undefined ? { ifNoneMatch: parsed.ifNoneMatch } : {}),
    });

    return { exitCode: 0, stdout: `${JSON.stringify(response, null, 2)}\n`, stderr: '' };
  } catch (error) {
    const code = error instanceof CatalogSearchError ? error.catalogSearchCode : CATALOG_ERROR_CODES.INVALID_INPUT;
    const message = error instanceof Error ? error.message : 'Unknown CLI failure';
    return { exitCode: 1, stdout: '', stderr: `${JSON.stringify({ error: { code, message } })}\n` };
  }
}
