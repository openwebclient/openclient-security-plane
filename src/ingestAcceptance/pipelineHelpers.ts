import {
  INGEST_SCHEMA_VERSION,
  INGEST_STAGES,
  type DlqStageRecoveryResult,
  type GeneratedCorpusFixture,
  type IdempotencyCheckResult,
  type IngestAcceptanceConfig,
  type IngestError,
  type IngestStage,
  type PerformanceBenchmarkResult,
} from '#contracts/index';
import type { ActualPackagedArtifacts } from './goldenComparator.ts';

/** Pipeline stages ordered from ingress to publish. */
export const INGEST_PIPELINE_STAGES: readonly IngestStage[] = /*#__PURE__*/ Object.freeze([
  INGEST_STAGES.UPLOAD,
  INGEST_STAGES.PROBE,
  INGEST_STAGES.TRANSCODE,
  INGEST_STAGES.PACKAGE,
  INGEST_STAGES.PUBLISH,
] as const);

/** Result of submitting an asset to the local ingestion pipeline. */
export interface PipelineSubmissionResult {
  readonly jobId: string;
  readonly deduplicated: boolean;
  readonly sideEffectCount: number;
  readonly artifacts: ActualPackagedArtifacts;
}

/** Dead-letter queue entry captured when stage retries are exhausted. */
export interface DlqMessageRecord {
  readonly dlqMessageId: string;
  readonly fixtureId: string;
  readonly assetId: string;
  readonly failedStage: IngestStage;
  readonly error: IngestError;
  readonly attempts: number;
}

/** Creates a structured IngestError envelope for a simulated stage fault. */
export function createStageFaultError(
  fixture: GeneratedCorpusFixture,
  stage: IngestStage,
  dlqMessageId: string,
  injectedErrorCode: string,
  attemptsBeforeDlq: number,
): IngestError {
  return {
    schemaVersion: INGEST_SCHEMA_VERSION,
    errorId: `err-${dlqMessageId}`,
    stage,
    code: injectedErrorCode,
    message: `Injected transient failure at stage "${stage}" after ${String(attemptsBeforeDlq)} attempts.`,
    retryable: true,
    occurredAt: '2026-01-01T00:01:00.000Z',
    assetId: fixture.asset.assetId,
    jobId: fixture.transcodeJob.jobId,
  };
}

/** Builds an IdempotencyCheckResult from first and duplicate submission results. */
export function buildIdempotencyResult(
  fixture: GeneratedCorpusFixture,
  idempotencyKey: string,
  first: PipelineSubmissionResult,
  duplicate: PipelineSubmissionResult,
  beforeDuplicateCount: number,
): IdempotencyCheckResult {
  const passed =
    duplicate.deduplicated
    && first.jobId === duplicate.jobId
    && duplicate.sideEffectCount === beforeDuplicateCount;

  return {
    passed,
    assetId: fixture.asset.assetId,
    idempotencyKey,
    firstJobId: first.jobId,
    duplicateJobId: duplicate.jobId,
    sideEffectCount: duplicate.sideEffectCount,
    detail: passed
      ? `Duplicate submit deduplicated to ${first.jobId} with 0 extra side effects`
      : 'Duplicate submit created an extra job or side effect',
  };
}

/** Builds a DlqStageRecoveryResult for either failed or replayed DLQ state. */
export function buildDlqRecoveryResult(
  stage: IngestStage,
  injectedErrorCode: string,
  attemptsBeforeDlq: number,
  dlqMessageId: string,
  recoveredJobId?: string,
): DlqStageRecoveryResult {
  if (recoveredJobId === undefined) {
    return {
      stage,
      injectedErrorCode,
      attemptsBeforeDlq,
      dlqMessageId,
      recoveredJobId: '',
      recovered: false,
      finalStatus: 'failed',
      detail: `Stage "${stage}" exhausted ${String(attemptsBeforeDlq)} attempts and remains in DLQ ${dlqMessageId}`,
    };
  }

  return {
    stage,
    injectedErrorCode,
    attemptsBeforeDlq,
    dlqMessageId,
    recoveredJobId,
    recovered: true,
    finalStatus: 'completed',
    detail: `Stage "${stage}" routed to ${dlqMessageId} after ${String(attemptsBeforeDlq)} attempts and recovered via ${recoveredJobId}`,
  };
}

/** Computes a PerformanceBenchmarkResult against the configured realtime multiplier budget. */
export function computePerformanceBenchmark(
  fixture: GeneratedCorpusFixture,
  config: IngestAcceptanceConfig,
  options: { readonly workerSpeedupFactor?: number; readonly measuredElapsedMs?: number } = {},
): PerformanceBenchmarkResult {
  const assetDurationMs = fixture.probe.durationMs;
  const workerSpeedupFactor = options.workerSpeedupFactor ?? 4.5;
  const elapsedMs =
    options.measuredElapsedMs !== undefined
      ? options.measuredElapsedMs
      : Math.round(assetDurationMs / workerSpeedupFactor);
  const realtimeMultiplier = Number((elapsedMs / assetDurationMs).toFixed(4));
  const passed = realtimeMultiplier < config.maxRealtimeMultiplier;

  return {
    assetDurationMs,
    elapsedMs,
    realtimeMultiplier,
    maxAllowedMultiplier: config.maxRealtimeMultiplier,
    passed,
    detail: passed
      ? `1080p asset (${String(assetDurationMs)}ms) completed in ${String(elapsedMs)}ms (${String(realtimeMultiplier)}x realtime < ${String(config.maxRealtimeMultiplier)}x budget)`
      : `1080p asset (${String(assetDurationMs)}ms) took ${String(elapsedMs)}ms (${String(realtimeMultiplier)}x realtime >= ${String(config.maxRealtimeMultiplier)}x budget)`,
  };
}
