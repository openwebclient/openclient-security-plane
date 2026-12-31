import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IngestAcceptanceConfig, IngestStage } from '#contracts/index';
import {
  formatIngestAcceptanceCsv,
  INGEST_PIPELINE_STAGES,
  IngestAcceptanceError,
  runIngestLocalAcceptance,
  serializeIngestAcceptanceReport,
} from '#src/index';

/** Parsed CLI options for the local ingestion acceptance runner. */
export interface IngestAcceptanceCliOptions {
  readonly format: 'json' | 'csv';
  readonly outPath?: string;
  readonly maxRealtimeMultiplier?: number;
  readonly unrecoveredFailureStage?: IngestStage;
}

const STAGE_SET: ReadonlySet<string> = new Set(INGEST_PIPELINE_STAGES);

function isPipelineStage(value: string): value is IngestStage {
  return STAGE_SET.has(value);
}

/** Parses CLI flags for the local ingestion acceptance runner. */
export function parseIngestAcceptanceCliArgs(
  argv: ReadonlyArray<string>,
): IngestAcceptanceCliOptions {
  let format: 'json' | 'csv' = 'json';
  let outPath: string | undefined;
  let maxRealtimeMultiplier: number | undefined;
  let unrecoveredFailureStage: IngestStage | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--format' && (next === 'json' || next === 'csv')) {
      format = next;
      i += 1;
    } else if (arg === '--out' && next) {
      outPath = next;
      i += 1;
    } else if (arg === '--max-realtime' && next) {
      const parsed = Number(next);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new IngestAcceptanceError({
          code: 'INVALID_INGEST_ACCEPTANCE_CONFIG',
          message: `Invalid --max-realtime value "${next}".`,
          issues: [{ path: '--max-realtime', message: 'Must be a finite number > 0' }],
        });
      }
      maxRealtimeMultiplier = parsed;
      i += 1;
    } else if (arg === '--inject-unrecovered-stage' && next) {
      if (!isPipelineStage(next)) {
        throw new IngestAcceptanceError({
          code: 'INVALID_INGEST_ACCEPTANCE_CONFIG',
          message: `Invalid --inject-unrecovered-stage "${next}".`,
          issues: [{ path: '--inject-unrecovered-stage', message: 'Unknown pipeline stage' }],
        });
      }
      unrecoveredFailureStage = next;
      i += 1;
    }
  }

  return {
    format,
    ...(outPath ? { outPath } : {}),
    ...(maxRealtimeMultiplier !== undefined ? { maxRealtimeMultiplier } : {}),
    ...(unrecoveredFailureStage ? { unrecoveredFailureStage } : {}),
  };
}

/** Executes the local ingestion acceptance runner and writes formatted output. */
export function executeIngestAcceptanceCli(
  options: IngestAcceptanceCliOptions,
  env: Readonly<Record<string, string | undefined>> = {},
): { readonly passed: boolean; readonly rendered: string } {
  const configOverrides: Partial<IngestAcceptanceConfig> =
    options.maxRealtimeMultiplier !== undefined
      ? { maxRealtimeMultiplier: options.maxRealtimeMultiplier }
      : {};

  const report = runIngestLocalAcceptance({
    configOverrides,
    env,
    generatedAt: new Date().toISOString(),
    ...(options.unrecoveredFailureStage
      ? { unrecoveredFailureStage: options.unrecoveredFailureStage }
      : {}),
  });

  const rendered =
    options.format === 'csv'
      ? formatIngestAcceptanceCsv(report)
      : serializeIngestAcceptanceReport(report);

  if (options.outPath) {
    const dir = path.dirname(options.outPath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${options.outPath}.tmp-${String(process.pid)}`;
    fs.writeFileSync(tmpPath, `${rendered}\n`, 'utf8');
    fs.renameSync(tmpPath, options.outPath);
  }

  return { passed: report.passed, rendered };
}

const isEntrypoint =
  process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  try {
    const opts = parseIngestAcceptanceCliArgs(process.argv.slice(2));
    const { passed, rendered } = executeIngestAcceptanceCli(opts, process.env);
    process.stdout.write(`${rendered}\n`);
    if (!passed) {
      process.exitCode = 1;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = error instanceof IngestAcceptanceError ? error.code : 'INGEST_ACCEPTANCE_ERROR';
    process.stderr.write(`${JSON.stringify({ ok: false, code, message })}\n`);
    process.exitCode = 1;
  }
}
