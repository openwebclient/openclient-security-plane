import { readFileSync } from 'node:fs';
import { INGEST_INTAKE_STATUSES } from '#contracts/index';
import { SERVICE_CLI_FLAGS } from '#src/constants/index';
import { toManifestDynamoRecord } from '#src/services/ingestIntakeParsers';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import {
  TRICKPLAY_SUBTITLE_ERROR_CODES,
  type TrickplayMode,
  type TrickplayOutputFormat,
  type TrickplaySubtitlesInput,
} from './contracts.ts';
import {
  isTrickplayMode,
  isTrickplayOutputFormat,
  isTrickplaySubtitlesInput,
} from './guards.ts';
import { IngestTrickplaySubtitlesService } from './ingestTrickplaySubtitlesService.ts';
import { IngestTrickplaySubtitlesError } from './IngestTrickplaySubtitlesError.ts';

/** Result returned by `runIngestTrickplaySubtitlesCli` for deterministic testing and CLI execution. */
export interface TrickplaySubtitlesCliResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

interface ParsedCliArgs {
  readonly help: boolean;
  readonly inputPath?: string;
  readonly mode?: TrickplayMode;
  readonly outputFormat?: TrickplayOutputFormat;
}

function parseArgs(argv: readonly string[]): ParsedCliArgs {
  let help = false;
  let inputPath: string | undefined;
  let mode: TrickplayMode | undefined;
  let outputFormat: TrickplayOutputFormat | undefined;

  for (let idx = 0; idx < argv.length; idx += 1) {
    const arg = argv[idx];
    const next = argv[idx + 1];
    if (arg === SERVICE_CLI_FLAGS.HELP || arg === SERVICE_CLI_FLAGS.HELP_SHORT) {
      help = true;
    } else if (arg === SERVICE_CLI_FLAGS.INPUT && next) {
      inputPath = next;
      idx += 1;
    } else if (arg === SERVICE_CLI_FLAGS.MODE && next) {
      if (!isTrickplayMode(next)) {
        throw new IngestTrickplaySubtitlesError({
          code: TRICKPLAY_SUBTITLE_ERROR_CODES.INVALID_INPUT,
          message: `Invalid --mode "${next}". Expected "ci" or "prod".`,
        });
      }
      mode = next;
      idx += 1;
    } else if (arg === SERVICE_CLI_FLAGS.OUTPUT_FORMAT && next) {
      if (!isTrickplayOutputFormat(next)) {
        throw new IngestTrickplaySubtitlesError({
          code: TRICKPLAY_SUBTITLE_ERROR_CODES.TRICKPLAY_CONFIG_INVALID,
          message: `Invalid --output-format "${next}". Expected "bif", "sprite_vtt", or "both".`,
        });
      }
      outputFormat = next;
      idx += 1;
    }
  }

  return {
    help,
    ...(inputPath !== undefined ? { inputPath } : {}),
    ...(mode !== undefined ? { mode } : {}),
    ...(outputFormat !== undefined ? { outputFormat } : {}),
  };
}

/**
 * Executes the `ingest-trickplay-subtitles` CLI pipeline against a JSON payload
 * and returns deterministic stdout/stderr and exit codes.
 */
export async function runIngestTrickplaySubtitlesCli(
  argv: readonly string[],
  stdinJson?: string,
): Promise<TrickplaySubtitlesCliResult> {
  try {
    const parsed = parseArgs(argv);
    if (parsed.help) {
      return {
        exitCode: 0,
        stdout: 'Usage: ingest-trickplay-subtitles --input <file.json> [--mode ci|prod] [--output-format bif|sprite_vtt|both]\n',
        stderr: '',
      };
    }

    const rawText = parsed.inputPath ? readFileSync(parsed.inputPath, 'utf8') : (stdinJson ?? '');
    if (rawText.trim().length === 0) {
      throw new IngestTrickplaySubtitlesError({
        code: TRICKPLAY_SUBTITLE_ERROR_CODES.INVALID_INPUT,
        message: 'Provide JSON input via --input <path> or stdin.',
      });
    }

    const payload: unknown = JSON.parse(rawText);
    if (!isTrickplaySubtitlesInput(payload)) {
      throw new IngestTrickplaySubtitlesError({
        code: TRICKPLAY_SUBTITLE_ERROR_CODES.INVALID_INPUT,
        message: 'Input JSON does not match TrickplaySubtitlesInput contract.',
      });
    }

    const effectiveInput: TrickplaySubtitlesInput = {
      ...payload,
      ...(parsed.mode !== undefined ? { mode: parsed.mode } : {}),
      ...(parsed.outputFormat !== undefined
        ? { trickplay: { ...payload.trickplay, outputFormat: parsed.outputFormat } }
        : {}),
    };

    const store = createInMemoryDynamoStore(() => 1_767_225_600);
    await store.putItem(
      toManifestDynamoRecord({
        schemaVersion: '1.0.0',
        assetId: effectiveInput.assetId,
        tenantId: effectiveInput.tenantId,
        idempotencyKey: `cli-${effectiveInput.assetId}`,
        objectKey: `ingest/${effectiveInput.tenantId}/${effectiveInput.assetId}/source.mp4`,
        filename: 'source.mp4',
        contentType: 'video/mp4',
        fileSizeBytes: effectiveInput.probeResult.fileSizeBytes,
        checksumSha256: '0'.repeat(64),
        status: INGEST_INTAKE_STATUSES.READY,
        malwareScanStatus: 'clean',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    const service = new IngestTrickplaySubtitlesService(store, () => 1_767_225_600, () => {});
    const result = await service.processAndPersist(effectiveInput);

    return { exitCode: 0, stdout: `${JSON.stringify(result, null, 2)}\n`, stderr: '' };
  } catch (error) {
    const code =
      error instanceof IngestTrickplaySubtitlesError
        ? error.code
        : TRICKPLAY_SUBTITLE_ERROR_CODES.INVALID_INPUT;
    const message = error instanceof Error ? error.message : 'Unknown CLI failure';

    return { exitCode: 1, stdout: '', stderr: `${JSON.stringify({ error: { code, message } })}\n` };
  }
}
