import { readFileSync } from 'node:fs';
import { INGEST_INTAKE_STATUSES, type PackagingFormat } from '#contracts/index';
import { SERVICE_CLI_FLAGS } from '#src/constants/index';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import { toManifestDynamoRecord } from '#src/services/ingestIntakeParsers';
import {
  TRANSCODE_ERROR_CODES,
  type TranscodeFanoutInput,
  type TranscodeMode,
} from './contracts.ts';
import { isPackagingFormat, isTranscodeFanoutInput, isTranscodeMode } from './guards.ts';
import { IngestTranscodeError } from './IngestTranscodeError.ts';
import { IngestTranscodeService } from './ingestTranscodeService.ts';

/** Result returned by `runIngestTranscodeCli` for deterministic testing and CLI execution. */
export interface TranscodeCliResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

interface ParsedCliArgs {
  readonly help: boolean;
  readonly inputPath?: string;
  readonly mode?: TranscodeMode;
  readonly format?: PackagingFormat;
}

function parseArgs(argv: readonly string[]): ParsedCliArgs {
  let help = false;
  let inputPath: string | undefined;
  let mode: TranscodeMode | undefined;
  let format: PackagingFormat | undefined;

  for (let idx = 0; idx < argv.length; idx += 1) {
    const arg = argv[idx];
    const next = argv[idx + 1];
    if (arg === SERVICE_CLI_FLAGS.HELP || arg === SERVICE_CLI_FLAGS.HELP_SHORT) {
      help = true;
    } else if (arg === SERVICE_CLI_FLAGS.INPUT && next) {
      inputPath = next;
      idx += 1;
    } else if (arg === SERVICE_CLI_FLAGS.MODE && next) {
      if (!isTranscodeMode(next)) {
        throw new IngestTranscodeError({
          code: TRANSCODE_ERROR_CODES.INVALID_INPUT,
          message: `Invalid --mode "${next}". Expected "ci" or "prod".`,
        });
      }
      mode = next;
      idx += 1;
    } else if (arg === SERVICE_CLI_FLAGS.FORMAT && next) {
      if (!isPackagingFormat(next)) {
        throw new IngestTranscodeError({
          code: TRANSCODE_ERROR_CODES.UNSUPPORTED_FORMAT,
          message: `Invalid --format "${next}". Expected "cmaf", "hls", or "dash".`,
        });
      }
      format = next;
      idx += 1;
    }
  }

  return {
    help,
    ...(inputPath !== undefined ? { inputPath } : {}),
    ...(mode !== undefined ? { mode } : {}),
    ...(format !== undefined ? { format } : {}),
  };
}

/**
 * Executes the `ingest-transcode-package` CLI pipeline against a JSON payload
 * and returns deterministic stdout/stderr and exit codes.
 */
export async function runIngestTranscodeCli(
  argv: readonly string[],
  stdinJson?: string,
): Promise<TranscodeCliResult> {
  try {
    const parsed = parseArgs(argv);
    if (parsed.help) {
      return {
        exitCode: 0,
        stdout: 'Usage: ingest-transcode-package --input <file.json> [--mode ci|prod] [--format cmaf|hls|dash]\n',
        stderr: '',
      };
    }

    const rawText = parsed.inputPath ? readFileSync(parsed.inputPath, 'utf8') : (stdinJson ?? '');
    if (rawText.trim().length === 0) {
      throw new IngestTranscodeError({
        code: TRANSCODE_ERROR_CODES.INVALID_INPUT,
        message: 'Provide JSON input via --input <path> or stdin.',
      });
    }

    const payload: unknown = JSON.parse(rawText);
    if (!isTranscodeFanoutInput(payload)) {
      throw new IngestTranscodeError({
        code: TRANSCODE_ERROR_CODES.INVALID_INPUT,
        message: 'Input JSON does not match TranscodeFanoutInput contract.',
      });
    }

    const effectiveInput: TranscodeFanoutInput = {
      ...payload,
      ...(parsed.mode !== undefined ? { mode: parsed.mode } : {}),
      ...(parsed.format !== undefined ? { packagingFormat: parsed.format } : {}),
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

    const service = new IngestTranscodeService(store, () => 1_767_225_600, () => {});
    const result = await service.planAndPersistFanout(effectiveInput);

    return { exitCode: 0, stdout: `${JSON.stringify(result, null, 2)}\n`, stderr: '' };
  } catch (error) {
    const code = error instanceof IngestTranscodeError ? error.code : TRANSCODE_ERROR_CODES.INVALID_INPUT;
    const message = error instanceof Error ? error.message : 'Unknown CLI failure';

    return { exitCode: 1, stdout: '', stderr: `${JSON.stringify({ error: { code, message } })}\n` };
  }
}
