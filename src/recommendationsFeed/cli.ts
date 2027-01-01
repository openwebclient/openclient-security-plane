import { readFileSync } from 'node:fs';
import { SERVICE_CLI_FLAGS } from '#src/constants/index';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import { DEFAULT_AB_EXPERIMENT_CONFIG } from './constants.ts';
import {
  RECOMMENDATIONS_ERROR_CODES,
  type ProjectFeedInput,
  type RankingVariant,
  type RecommendationsFeedProjection,
} from './contracts.ts';
import { isProjectFeedInput, isRankingVariant } from './guards.ts';
import { RecommendationsFeedError } from './RecommendationsFeedError.ts';
import { RecommendationsFeedService } from './RecommendationsFeedService.ts';

/** Result returned by `runRecommendationsFeedCli` for deterministic CLI execution. */
export interface RecommendationsCliResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

type OutputFormat = 'json' | 'csv';

interface ParsedCliArgs {
  readonly help: boolean;
  readonly inputPath?: string;
  readonly variant?: RankingVariant;
  readonly format: OutputFormat;
}

function parseArgs(argv: readonly string[]): ParsedCliArgs {
  let help = false;
  let inputPath: string | undefined;
  let variant: RankingVariant | undefined;
  let format: OutputFormat = 'json';

  for (let idx = 0; idx < argv.length; idx += 1) {
    const arg = argv[idx];
    const next = argv[idx + 1];
    if (arg === SERVICE_CLI_FLAGS.HELP || arg === SERVICE_CLI_FLAGS.HELP_SHORT) {
      help = true;
    } else if (arg === SERVICE_CLI_FLAGS.INPUT && next) {
      inputPath = next;
      idx += 1;
    } else if (arg === SERVICE_CLI_FLAGS.VARIANT && next) {
      if (!isRankingVariant(next)) {
        throw new RecommendationsFeedError(
          RECOMMENDATIONS_ERROR_CODES.INVALID_INPUT,
          `Invalid --variant "${next}".`,
        );
      }
      variant = next;
      idx += 1;
    } else if (arg === SERVICE_CLI_FLAGS.FORMAT && next) {
      if (next !== 'json' && next !== 'csv') {
        throw new RecommendationsFeedError(
          RECOMMENDATIONS_ERROR_CODES.INVALID_INPUT,
          `Invalid --format "${next}". Expected "json" or "csv".`,
        );
      }
      format = next;
      idx += 1;
    }
  }

  return {
    help,
    format,
    ...(inputPath !== undefined ? { inputPath } : {}),
    ...(variant !== undefined ? { variant } : {}),
  };
}

function formatProjectionCsv(projection: RecommendationsFeedProjection): string {
  const header = 'rank,mediaId,title,score,variant,rankingVersion';
  const rows = projection.items.map(
    (item) =>
      `${item.rank},${item.mediaId},"${item.title.replaceAll('"', '""')}",${item.score},${projection.variant},${projection.rankingVersion}`,
  );
  return [header, ...rows].join('\n');
}

/**
 * Executes the `recommendations-feed-projection` CLI pipeline and returns
 * deterministic stdout/stderr and exit codes.
 */
export async function runRecommendationsFeedCli(
  argv: readonly string[],
  stdinJson?: string,
): Promise<RecommendationsCliResult> {
  try {
    const parsed = parseArgs(argv);
    if (parsed.help) {
      return {
        exitCode: 0,
        stdout: 'Usage: recommendations-feed-projection [--input <path>] [--variant <variant>] [--format json|csv]\n',
        stderr: '',
      };
    }

    const rawJson = parsed.inputPath ? readFileSync(parsed.inputPath, 'utf8') : stdinJson;
    if (!rawJson || rawJson.trim().length === 0) {
      throw new RecommendationsFeedError(
        RECOMMENDATIONS_ERROR_CODES.INVALID_INPUT,
        'Provide --input <path> or stdin JSON payload.',
      );
    }

    const decoded: unknown = JSON.parse(rawJson);
    if (!isProjectFeedInput(decoded)) {
      throw new RecommendationsFeedError(
        RECOMMENDATIONS_ERROR_CODES.INVALID_INPUT,
        'Input JSON does not satisfy ProjectFeedInput contract.',
      );
    }

    const input: ProjectFeedInput =
      parsed.variant !== undefined
        ? {
            ...decoded,
            abConfig: {
              ...(decoded.abConfig ?? DEFAULT_AB_EXPERIMENT_CONFIG),
              overrideVariant: parsed.variant,
            },
          }
        : decoded;

    const service = new RecommendationsFeedService(createInMemoryDynamoStore());
    const result = await service.projectFeed(input);
    const stdout =
      parsed.format === 'csv'
        ? `${formatProjectionCsv(result.projection)}\n`
        : `${JSON.stringify(result.projection, null, 2)}\n`;

    return { exitCode: 0, stdout, stderr: '' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { exitCode: 1, stdout: '', stderr: `${message}\n` };
  }
}
