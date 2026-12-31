import {
  INGEST_ACCEPTANCE_SCHEMA_VERSION,
  type CorpusFixtureSpec,
  type IngestAcceptanceConfig,
  type IngestAcceptanceReport,
  type IngestStage,
} from '#contracts/index';
import { DEFAULT_1080P_CORPUS_SPEC, generateCorpusFixture } from './corpusGenerator.ts';
import { resolveIngestAcceptanceConfig } from './defaults.ts';
import { compareGoldenArtifacts } from './goldenComparator.ts';
import {
  INGEST_PIPELINE_STAGES,
  LocalIngestionPipeline,
} from './localPipelineSimulator.ts';

/** Options for running the local ingestion acceptance suite. */
export interface RunIngestLocalAcceptanceOptions {
  readonly configOverrides?: Partial<IngestAcceptanceConfig>;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly corpusSpec?: CorpusFixtureSpec;
  readonly generatedAt?: string;
  readonly workerSpeedupFactor?: number;
  readonly measuredElapsedMs?: number;
  readonly unrecoveredFailureStage?: IngestStage;
}

/**
 * Executes the full local ingestion acceptance suite:
 * 1. Deterministic corpus fixture generation (10-min 1080p default)
 * 2. Golden-file comparison (master manifest, rungs, BIF, subtitles)
 * 3. Duplicate-submit idempotency verification
 * 4. Per-stage failure injection with DLQ capture and replay recovery
 * 5. Reference worker performance benchmark (< 3x realtime)
 */
export function runIngestLocalAcceptance(
  options: RunIngestLocalAcceptanceOptions = {},
): IngestAcceptanceReport {
  const config = resolveIngestAcceptanceConfig(options.configOverrides, options.env);
  const spec: CorpusFixtureSpec = options.corpusSpec ?? {
    ...DEFAULT_1080P_CORPUS_SPEC,
    durationMs: config.referenceAssetDurationMs,
  };
  const fixture = generateCorpusFixture(spec);
  const pipeline = new LocalIngestionPipeline();

  const submission = pipeline.submitAsset(fixture, `accept-${fixture.fixtureId}`);
  const goldenComparison = compareGoldenArtifacts(fixture, submission.artifacts);
  const idempotency = pipeline.verifyDuplicateSubmitIdempotency(
    fixture,
    `idem-${fixture.fixtureId}`,
  );

  const dlqRecovery = INGEST_PIPELINE_STAGES.map((stage) =>
    pipeline.runStageFaultInjectionAndRecovery(
      fixture,
      stage,
      config.maxStageRetries,
      options.unrecoveredFailureStage !== stage,
    ),
  );

  const performance = pipeline.measureReferencePerformance(fixture, config, {
    ...(options.workerSpeedupFactor !== undefined
      ? { workerSpeedupFactor: options.workerSpeedupFactor }
      : {}),
    ...(options.measuredElapsedMs !== undefined
      ? { measuredElapsedMs: options.measuredElapsedMs }
      : {}),
  });

  const checksPassed = [
    goldenComparison.passed,
    idempotency.passed,
    ...dlqRecovery.map((entry) => entry.recovered),
    performance.passed,
  ];
  const passedChecks = checksPassed.filter(Boolean).length;
  const totalChecks = checksPassed.length;
  const failedChecks = totalChecks - passedChecks;

  return {
    schemaVersion: INGEST_ACCEPTANCE_SCHEMA_VERSION,
    passed: failedChecks === 0,
    generatedAt: options.generatedAt ?? '2026-01-01T00:00:00.000Z',
    config,
    fixtureId: fixture.fixtureId,
    goldenComparison,
    idempotency,
    dlqRecovery,
    performance,
    summary: {
      totalChecks,
      passedChecks,
      failedChecks,
    },
  };
}
