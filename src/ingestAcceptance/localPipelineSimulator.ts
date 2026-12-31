import type {
  DlqStageRecoveryResult,
  GeneratedCorpusFixture,
  IdempotencyCheckResult,
  IngestAcceptanceConfig,
  IngestStage,
  PerformanceBenchmarkResult,
} from '#contracts/index';
import type { ActualPackagedArtifacts } from './goldenComparator.ts';
import {
  buildDlqRecoveryResult,
  buildIdempotencyResult,
  computePerformanceBenchmark,
  createStageFaultError,
  type DlqMessageRecord,
  type PipelineSubmissionResult,
} from './pipelineHelpers.ts';

export {
  INGEST_PIPELINE_STAGES,
  type DlqMessageRecord,
  type PipelineSubmissionResult,
} from './pipelineHelpers.ts';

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
    const duplicate = this.submitAsset(fixture, idempotencyKey);
    return buildIdempotencyResult(fixture, idempotencyKey, first, duplicate, first.sideEffectCount);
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
    const ingestError = createStageFaultError(
      fixture,
      stage,
      dlqMessageId,
      injectedErrorCode,
      attemptsBeforeDlq,
    );

    this.dlq.set(dlqMessageId, {
      dlqMessageId,
      fixtureId: fixture.fixtureId,
      assetId: fixture.asset.assetId,
      failedStage: stage,
      error: ingestError,
      attempts: attemptsBeforeDlq,
    });

    if (!recoverFromDlq) {
      return buildDlqRecoveryResult(stage, injectedErrorCode, attemptsBeforeDlq, dlqMessageId);
    }

    const replayed = this.submitAsset(fixture, `dlq-replay-${dlqMessageId}`);
    this.dlq.delete(dlqMessageId);
    return buildDlqRecoveryResult(
      stage,
      injectedErrorCode,
      attemptsBeforeDlq,
      dlqMessageId,
      replayed.jobId,
    );
  }

  public getDlqDepth(): number {
    return this.dlq.size;
  }

  public measureReferencePerformance(
    fixture: GeneratedCorpusFixture,
    config: IngestAcceptanceConfig,
    options: { readonly workerSpeedupFactor?: number; readonly measuredElapsedMs?: number } = {},
  ): PerformanceBenchmarkResult {
    return computePerformanceBenchmark(fixture, config, options);
  }
}
