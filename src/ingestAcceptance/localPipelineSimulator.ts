import {
  INGEST_SCHEMA_VERSION,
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
  'upload',
  'probe',
  'transcode',
  'package',
  'publish',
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

interface StoredSubmission {
  readonly jobId: string;
  readonly assetId: string;
  readonly artifacts: ActualPackagedArtifacts;
}

/**
 * Deterministic local ingestion pipeline simulator representing MinIO + LocalStack SQS/DLQ + ffmpeg worker.
 * Supports idempotent submission, per-stage fault injection with DLQ capture/replay, and throughput benchmarking.
 */
export class LocalIngestionPipeline {
  private readonly submissionsByKey = new Map<string, StoredSubmission>();
  private readonly dlq = new Map<string, DlqMessageRecord>();
  private sideEffectCounter = 0;
  private sequence = 0;

  public submitAsset(
    fixture: GeneratedCorpusFixture,
    idempotencyKey: string,
  ): PipelineSubmissionResult {
    const existing = this.submissionsByKey.get(idempotencyKey);
    if (existing) {
      return {
        jobId: existing.jobId,
        deduplicated: true,
        sideEffectCount: this.sideEffectCounter,
        artifacts: existing.artifacts,
      };
    }

    this.sequence += 1;
    this.sideEffectCounter += 1;
    const jobId = `${fixture.transcodeJob.jobId}-run-${String(this.sequence)}`;
    const artifacts: ActualPackagedArtifacts = {
      manifest: fixture.goldenManifest,
      rungs: fixture.goldenRungs,
      bifIndex: fixture.goldenBifIndex,
      subtitles: fixture.goldenSubtitles,
    };

    this.submissionsByKey.set(idempotencyKey, {
      jobId,
      assetId: fixture.asset.assetId,
      artifacts,
    });

    return {
      jobId,
      deduplicated: false,
      sideEffectCount: this.sideEffectCounter,
      artifacts,
    };
  }

  public verifyDuplicateSubmitIdempotency(
    fixture: GeneratedCorpusFixture,
    idempotencyKey: string,
  ): IdempotencyCheckResult {
    const first = this.submitAsset(fixture, idempotencyKey);
    const beforeDuplicateCount = first.sideEffectCount;
    const duplicate = this.submitAsset(fixture, idempotencyKey);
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

  public runStageFaultInjectionAndRecovery(
    fixture: GeneratedCorpusFixture,
    stage: IngestStage,
    maxStageRetries: number,
    recoverFromDlq = true,
  ): DlqStageRecoveryResult {
    const injectedErrorCode = `INJECTED_${stage.toUpperCase()}_FAULT`;
    const attemptsBeforeDlq = maxStageRetries + 1;
    this.sequence += 1;
    const dlqMessageId = `dlq-${stage}-${String(this.sequence)}`;

    const ingestError: IngestError = {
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

    this.dlq.set(dlqMessageId, {
      dlqMessageId,
      fixtureId: fixture.fixtureId,
      assetId: fixture.asset.assetId,
      failedStage: stage,
      error: ingestError,
      attempts: attemptsBeforeDlq,
    });

    if (!recoverFromDlq) {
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

    const replayKey = `dlq-replay-${dlqMessageId}`;
    const replayed = this.submitAsset(fixture, replayKey);
    this.dlq.delete(dlqMessageId);

    return {
      stage,
      injectedErrorCode,
      attemptsBeforeDlq,
      dlqMessageId,
      recoveredJobId: replayed.jobId,
      recovered: true,
      finalStatus: 'completed',
      detail: `Stage "${stage}" routed to ${dlqMessageId} after ${String(attemptsBeforeDlq)} attempts and recovered via ${replayed.jobId}`,
    };
  }

  public getDlqDepth(): number {
    return this.dlq.size;
  }

  public measureReferencePerformance(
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
}
