import type { IngestStage } from './ingestError.ts';
import type { MediaAsset } from './mediaAsset.ts';
import type { PackagingFormat, PackagingProfile } from './packagingProfile.ts';
import type { ProbeResult } from './probeResult.ts';
import type { TranscodeJob, TranscodeRenditionTarget } from './transcodeJob.ts';

/** Current schema version for local ingestion acceptance artifacts and reports. */
export const INGEST_ACCEPTANCE_SCHEMA_VERSION = '1.0.0' as const;

/** Frozen enum of pipeline stages exercised by local ingestion acceptance. */
export const INGEST_ACCEPTANCE_STAGES = /*#__PURE__*/ Object.freeze({
  UPLOAD: 'upload',
  PROBE: 'probe',
  TRANSCODE: 'transcode',
  PACKAGE: 'package',
  PUBLISH: 'publish',
  VALIDATION: 'validation',
} as const);

/** Frozen enum of typed error codes for local ingestion acceptance. */
export const INGEST_ACCEPTANCE_ERROR_CODES = /*#__PURE__*/ Object.freeze({
  INVALID_INGEST_ACCEPTANCE_CONFIG: 'INVALID_INGEST_ACCEPTANCE_CONFIG',
  CORPUS_FIXTURE_INVALID: 'CORPUS_FIXTURE_INVALID',
  GOLDEN_FILE_MISMATCH: 'GOLDEN_FILE_MISMATCH',
  IDEMPOTENCY_VIOLATION: 'IDEMPOTENCY_VIOLATION',
  DLQ_RECOVERY_FAILED: 'DLQ_RECOVERY_FAILED',
  PERFORMANCE_BUDGET_EXCEEDED: 'PERFORMANCE_BUDGET_EXCEEDED',
  STAGE_FAILURE_INJECTED: 'STAGE_FAILURE_INJECTED',
} as const);

export type IngestAcceptanceErrorCode =
  (typeof INGEST_ACCEPTANCE_ERROR_CODES)[keyof typeof INGEST_ACCEPTANCE_ERROR_CODES];

const INGEST_ACCEPTANCE_ERROR_CODE_SET: ReadonlySet<string> = new Set(
  Object.values(INGEST_ACCEPTANCE_ERROR_CODES),
);

/** Runtime type guard for IngestAcceptanceErrorCode. */
export function isIngestAcceptanceErrorCode(value: unknown): value is IngestAcceptanceErrorCode {
  return typeof value === 'string' && INGEST_ACCEPTANCE_ERROR_CODE_SET.has(value);
}

/** Configuration for the local ingestion acceptance harness. */
export interface IngestAcceptanceConfig {
  readonly schemaVersion: string;
  readonly minIoEndpoint: string;
  readonly localStackEndpoint: string;
  readonly sourceBucket: string;
  readonly packagedBucket: string;
  readonly queueName: string;
  readonly dlqName: string;
  readonly maxRealtimeMultiplier: number;
  readonly referenceAssetDurationMs: number;
  readonly maxStageRetries: number;
  readonly strictGoldenComparison: boolean;
}

/** Input specification for deterministic corpus fixture generation. */
export interface CorpusFixtureSpec {
  readonly fixtureId: string;
  readonly tenantId: string;
  readonly title: string;
  readonly durationMs: number;
  readonly width: number;
  readonly height: number;
  readonly frameRate: number;
  readonly audioChannels: number;
  readonly subtitleLanguages: readonly string[];
  readonly rungs: readonly TranscodeRenditionTarget[];
  readonly packagingFormat: PackagingFormat;
}

/** Deterministic golden media playlist artifact for a single transcode rung. */
export interface GoldenRungArtifact {
  readonly renditionId: string;
  readonly playlistContent: string;
  readonly segmentCount: number;
  readonly checksumSha256: string;
}

/** Deterministic golden BIF trickplay index metadata. */
export interface GoldenBifIndex {
  readonly magic: string;
  readonly version: number;
  readonly frameCount: number;
  readonly intervalMs: number;
  readonly checksumSha256: string;
}

/** Deterministic golden subtitle artifact. */
export interface GoldenSubtitleArtifact {
  readonly language: string;
  readonly format: 'vtt' | 'ttml';
  readonly content: string;
  readonly checksumSha256: string;
}

/** Complete generated corpus fixture with contracts and golden-file artifacts. */
export interface GeneratedCorpusFixture {
  readonly schemaVersion: string;
  readonly fixtureId: string;
  readonly asset: MediaAsset;
  readonly probe: ProbeResult;
  readonly transcodeJob: TranscodeJob;
  readonly packagingProfile: PackagingProfile;
  readonly goldenManifest: string;
  readonly goldenManifestChecksumSha256: string;
  readonly goldenRungs: readonly GoldenRungArtifact[];
  readonly goldenBifIndex: GoldenBifIndex;
  readonly goldenSubtitles: readonly GoldenSubtitleArtifact[];
}

/** Canonical golden artifact categories compared during ingest acceptance. */
export const GOLDEN_ARTIFACT_KINDS = Object.freeze({
  MANIFEST: 'manifest',
  RUNG: 'rung',
  BIF: 'bif',
  SUBTITLE: 'subtitle',
} as const);

export type GoldenArtifactKind = (typeof GOLDEN_ARTIFACT_KINDS)[keyof typeof GOLDEN_ARTIFACT_KINDS];

const VALID_GOLDEN_ARTIFACT_KINDS: ReadonlySet<string> = new Set(
  Object.values(GOLDEN_ARTIFACT_KINDS),
);

/** Runtime guard checking whether a value is a valid `GoldenArtifactKind`. */
export function isGoldenArtifactKind(value: unknown): value is GoldenArtifactKind {
  return typeof value === 'string' && VALID_GOLDEN_ARTIFACT_KINDS.has(value);
}

/** Individual artifact diff entry from golden-file comparison. */
export interface GoldenDiffEntry {
  readonly artifactKind: GoldenArtifactKind;
  readonly artifactId: string;
  readonly matched: boolean;
  readonly expectedChecksum: string;
  readonly actualChecksum: string;
  readonly detail: string;
}

/** Aggregate result of golden-file comparison across manifest, rungs, BIF, and subtitles. */
export interface GoldenComparisonResult {
  readonly passed: boolean;
  readonly diffs: readonly GoldenDiffEntry[];
}

/** Result of duplicate-submit idempotency verification. */
export interface IdempotencyCheckResult {
  readonly passed: boolean;
  readonly assetId: string;
  readonly idempotencyKey: string;
  readonly firstJobId: string;
  readonly duplicateJobId: string;
  readonly sideEffectCount: number;
  readonly detail: string;
}

/** Result of per-stage failure injection and DLQ recovery verification. */
export interface DlqStageRecoveryResult {
  readonly stage: IngestStage;
  readonly injectedErrorCode: string;
  readonly attemptsBeforeDlq: number;
  readonly dlqMessageId: string;
  readonly recoveredJobId: string;
  readonly recovered: boolean;
  readonly finalStatus: 'completed' | 'failed';
  readonly detail: string;
}

/** Result of 10-min 1080p reference worker performance benchmark (< 3x realtime). */
export interface PerformanceBenchmarkResult {
  readonly assetDurationMs: number;
  readonly elapsedMs: number;
  readonly realtimeMultiplier: number;
  readonly maxAllowedMultiplier: number;
  readonly passed: boolean;
  readonly detail: string;
}

/** Aggregate pass/fail counts for an ingestion acceptance report. */
export interface IngestAcceptanceSummary {
  readonly totalChecks: number;
  readonly passedChecks: number;
  readonly failedChecks: number;
}

/** Deterministic, schema-versioned local ingestion acceptance report. */
export interface IngestAcceptanceReport {
  readonly schemaVersion: string;
  readonly passed: boolean;
  readonly generatedAt: string;
  readonly config: IngestAcceptanceConfig;
  readonly fixtureId: string;
  readonly goldenComparison: GoldenComparisonResult;
  readonly idempotency: IdempotencyCheckResult;
  readonly dlqRecovery: readonly DlqStageRecoveryResult[];
  readonly performance: PerformanceBenchmarkResult;
  readonly summary: IngestAcceptanceSummary;
}

/** Runtime type guard for IngestAcceptanceReport top-level shape. */
export function isIngestAcceptanceReport(value: unknown): value is IngestAcceptanceReport {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record['schemaVersion'] === 'string'
    && typeof record['passed'] === 'boolean'
    && typeof record['generatedAt'] === 'string'
    && typeof record['fixtureId'] === 'string'
    && typeof record['config'] === 'object'
    && record['config'] !== null
    && typeof record['goldenComparison'] === 'object'
    && record['goldenComparison'] !== null
    && typeof record['idempotency'] === 'object'
    && record['idempotency'] !== null
    && Array.isArray(record['dlqRecovery'])
    && typeof record['performance'] === 'object'
    && record['performance'] !== null
    && typeof record['summary'] === 'object'
    && record['summary'] !== null
  );
}
