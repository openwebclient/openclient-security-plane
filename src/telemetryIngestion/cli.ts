import { readFileSync } from 'node:fs';
import { SERVICE_CLI_FLAGS } from '#src/constants/index';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import {
  TELEMETRY_ERROR_CODES,
  type PiiScrubMode,
  type TelemetryBatchInput,
} from './contracts.ts';
import { isPiiScrubMode, isTelemetryBatchInput } from './guards.ts';
import { TelemetrySchemaRegistry } from './schemaRegistry.ts';
import { TelemetryIngestionError } from './TelemetryIngestionError.ts';
import { TelemetryIngestionService } from './telemetryIngestionService.ts';

/** Result returned by `runTelemetryIngestionCli` for deterministic CLI execution and testing. */
export interface TelemetryCliResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

interface ParsedCliArgs {
  readonly help: boolean;
  readonly inputPath?: string;
  readonly piiMode?: PiiScrubMode;
  readonly qoeRate?: number;
}

function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  let help = false;
  let inputPath: string | undefined;
  let piiMode: PiiScrubMode | undefined;
  let qoeRate: number | undefined;

  for (let idx = 0; idx < argv.length; idx += 1) {
    const arg = argv[idx];
    const next = argv[idx + 1];
    if (arg === SERVICE_CLI_FLAGS.HELP || arg === SERVICE_CLI_FLAGS.HELP_SHORT) {
      help = true;
    } else if (arg === SERVICE_CLI_FLAGS.INPUT && next) {
      inputPath = next;
      idx += 1;
    } else if (arg === SERVICE_CLI_FLAGS.PII_MODE && next) {
      if (!isPiiScrubMode(next)) {
        throw new TelemetryIngestionError({
          code: TELEMETRY_ERROR_CODES.INVALID_INPUT,
          message: `Invalid --pii-mode "${next}". Expected "redact" or "hash".`,
        });
      }
      piiMode = next;
      idx += 1;
    } else if (arg === SERVICE_CLI_FLAGS.QOE_RATE && next) {
      const parsed = Number(next);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
        throw new TelemetryIngestionError({
          code: TELEMETRY_ERROR_CODES.INVALID_INPUT,
          message: `Invalid --qoe-rate "${next}". Expected a number in [0, 1].`,
        });
      }
      qoeRate = parsed;
      idx += 1;
    }
  }

  return {
    help,
    ...(inputPath !== undefined ? { inputPath } : {}),
    ...(piiMode !== undefined ? { piiMode } : {}),
    ...(qoeRate !== undefined ? { qoeRate } : {}),
  };
}

/**
 * Executes the `telemetry-ingestion` CLI pipeline against a JSON batch payload
 * and returns deterministic stdout/stderr and exit codes.
 */
export async function runTelemetryIngestionCli(
  argv: readonly string[],
  stdinJson?: string,
): Promise<TelemetryCliResult> {
  try {
    const parsed = parseCliArgs(argv);
    if (parsed.help) {
      return {
        exitCode: 0,
        stdout: 'Usage: telemetry-ingestion --input <file.json> [--pii-mode redact|hash] [--qoe-rate <0..1>]\n',
        stderr: '',
      };
    }

    const rawText = parsed.inputPath ? readFileSync(parsed.inputPath, 'utf8') : (stdinJson ?? '');
    if (rawText.trim().length === 0) {
      throw new TelemetryIngestionError({
        code: TELEMETRY_ERROR_CODES.INVALID_INPUT,
        message: 'Provide JSON batch input via --input <path> or stdin.',
      });
    }

    const payload: unknown = JSON.parse(rawText);
    if (!isTelemetryBatchInput(payload)) {
      throw new TelemetryIngestionError({
        code: TELEMETRY_ERROR_CODES.INVALID_INPUT,
        message: 'Input JSON does not match TelemetryBatchInput contract.',
      });
    }

    const effectiveInput: TelemetryBatchInput = {
      ...payload,
      ...(parsed.piiMode !== undefined
        ? { piiScrub: { ...payload.piiScrub, mode: parsed.piiMode } }
        : {}),
      ...(parsed.qoeRate !== undefined
        ? { qoeSampling: { ...payload.qoeSampling, sampleRate: parsed.qoeRate } }
        : {}),
    };

    const store = createInMemoryDynamoStore(() => 1_767_225_600);
    const registry = new TelemetrySchemaRegistry();
    const service = new TelemetryIngestionService(store, registry, () => 1_767_225_600, () => {});
    const result = await service.ingestBatch(effectiveInput);

    return { exitCode: 0, stdout: `${JSON.stringify(result, null, 2)}\n`, stderr: '' };
  } catch (error) {
    const code =
      error instanceof TelemetryIngestionError
        ? error.telemetryCode
        : TELEMETRY_ERROR_CODES.INVALID_INPUT;
    const message = error instanceof Error ? error.message : 'Unknown CLI failure';

    return { exitCode: 1, stdout: '', stderr: `${JSON.stringify({ error: { code, message } })}\n` };
  }
}
