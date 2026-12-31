import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  INGEST_ACCEPTANCE_ERROR_CODES,
  INGEST_ACCEPTANCE_REPORT_SCHEMA,
  INGEST_ACCEPTANCE_SCHEMA_VERSION,
  isIngestAcceptanceErrorCode,
  isIngestAcceptanceReport,
} from '#contracts/index';
import {
  compareGoldenArtifacts,
  DEFAULT_1080P_CORPUS_SPEC,
  DEFAULT_INGEST_ACCEPTANCE_CONFIG,
  formatIngestAcceptanceCsv,
  generateCorpusFixture,
  INGEST_PIPELINE_STAGES,
  IngestAcceptanceError,
  LocalIngestionPipeline,
  resolveIngestAcceptanceConfig,
  runIngestLocalAcceptance,
  serializeIngestAcceptanceReport,
  validateIngestAcceptanceReportStructure,
} from '#src/index';

describe('ingest-local-acceptance unit suite (#62)', () => {
  it('resolves config with explicit precedence: overrides > env > defaults', () => {
    const resolved = resolveIngestAcceptanceConfig(
      { maxRealtimeMultiplier: 2.5 },
      {
        INGEST_ACCEPTANCE_MINIO_ENDPOINT: 'http://127.0.0.1:9100',
        INGEST_ACCEPTANCE_LOCALSTACK_ENDPOINT: 'https://localstack.internal:4566',
        INGEST_ACCEPTANCE_SOURCE_BUCKET: 'custom-src',
        INGEST_ACCEPTANCE_PACKAGED_BUCKET: 'custom-pkg',
        INGEST_ACCEPTANCE_QUEUE_NAME: 'custom-q',
        INGEST_ACCEPTANCE_DLQ_NAME: 'custom-dlq',
        INGEST_ACCEPTANCE_MAX_REALTIME_MULTIPLIER: '4',
        INGEST_ACCEPTANCE_ASSET_DURATION_MS: '120000',
        INGEST_ACCEPTANCE_MAX_STAGE_RETRIES: '3',
        INGEST_ACCEPTANCE_STRICT_GOLDEN: 'false',
      },
    );

    assert.equal(resolved.maxRealtimeMultiplier, 2.5);
    assert.equal(resolved.minIoEndpoint, 'http://127.0.0.1:9100');
    assert.equal(resolved.localStackEndpoint, 'https://localstack.internal:4566');
    assert.equal(resolved.sourceBucket, 'custom-src');
    assert.equal(resolved.packagedBucket, 'custom-pkg');
    assert.equal(resolved.queueName, 'custom-q');
    assert.equal(resolved.dlqName, 'custom-dlq');
    assert.equal(resolved.referenceAssetDurationMs, 120_000);
    assert.equal(resolved.maxStageRetries, 3);
    assert.equal(resolved.strictGoldenComparison, false);
    assert.equal(DEFAULT_INGEST_ACCEPTANCE_CONFIG.schemaVersion, INGEST_ACCEPTANCE_SCHEMA_VERSION);
  });

  it('fails closed on invalid configuration values', () => {
    assert.throws(
      () => resolveIngestAcceptanceConfig({}, { INGEST_ACCEPTANCE_MAX_REALTIME_MULTIPLIER: 'not-a-num' }),
      (err: unknown) => err instanceof IngestAcceptanceError
        && err.code === INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
    );
    assert.throws(
      () => resolveIngestAcceptanceConfig({}, { INGEST_ACCEPTANCE_STRICT_GOLDEN: 'maybe' }),
      (err: unknown) => err instanceof IngestAcceptanceError
        && err.code === INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
    );
    assert.throws(
      () => resolveIngestAcceptanceConfig({ minIoEndpoint: 'ftp://invalid-host' }),
      (err: unknown) => err instanceof IngestAcceptanceError
        && err.code === INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
    );
    assert.throws(
      () => resolveIngestAcceptanceConfig({ minIoEndpoint: 'not-a-url' }),
      (err: unknown) => err instanceof IngestAcceptanceError
        && err.code === INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
    );
    assert.throws(
      () => resolveIngestAcceptanceConfig({ sourceBucket: '   ' }),
      (err: unknown) => err instanceof IngestAcceptanceError
        && err.code === INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
    );
    assert.throws(
      () => resolveIngestAcceptanceConfig({ maxRealtimeMultiplier: 0 }),
      (err: unknown) => err instanceof IngestAcceptanceError
        && err.code === INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
    );
    assert.throws(
      () => resolveIngestAcceptanceConfig({ referenceAssetDurationMs: 12.5 }),
      (err: unknown) => err instanceof IngestAcceptanceError
        && err.code === INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
    );
    assert.throws(
      () => resolveIngestAcceptanceConfig({ maxStageRetries: -1 }),
      (err: unknown) => err instanceof IngestAcceptanceError
        && err.code === INGEST_ACCEPTANCE_ERROR_CODES.INVALID_INGEST_ACCEPTANCE_CONFIG,
    );
  });

  it('generates deterministic corpus fixtures and rejects invalid specs', () => {
    const first = generateCorpusFixture(DEFAULT_1080P_CORPUS_SPEC);
    const second = generateCorpusFixture(DEFAULT_1080P_CORPUS_SPEC);
    assert.deepEqual(first, second);
    assert.equal(first.probe.durationMs, 600_000);
    assert.equal(first.goldenRungs.length, 3);
    assert.equal(first.goldenSubtitles.length, 2);
    assert.equal(first.goldenBifIndex.frameCount, 60);

    assert.throws(
      () => generateCorpusFixture({ ...DEFAULT_1080P_CORPUS_SPEC, fixtureId: '' }),
      (err: unknown) => err instanceof IngestAcceptanceError
        && err.code === INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID,
    );
    assert.throws(
      () => generateCorpusFixture({ ...DEFAULT_1080P_CORPUS_SPEC, tenantId: ' ' }),
      (err: unknown) => err instanceof IngestAcceptanceError
        && err.code === INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID,
    );
    assert.throws(
      () => generateCorpusFixture({ ...DEFAULT_1080P_CORPUS_SPEC, durationMs: 0 }),
      (err: unknown) => err instanceof IngestAcceptanceError
        && err.code === INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID,
    );
    assert.throws(
      () => generateCorpusFixture({ ...DEFAULT_1080P_CORPUS_SPEC, rungs: [] }),
      (err: unknown) => err instanceof IngestAcceptanceError
        && err.code === INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID,
    );
  });

  it('detects golden-file mismatches across manifest, rungs, BIF, and subtitles', () => {
    const fixture = generateCorpusFixture();
    const ok = compareGoldenArtifacts(fixture, {
      manifest: fixture.goldenManifest,
      rungs: fixture.goldenRungs,
      bifIndex: fixture.goldenBifIndex,
      subtitles: fixture.goldenSubtitles,
    });
    assert.equal(ok.passed, true);

    const broken = compareGoldenArtifacts(fixture, {
      manifest: `${fixture.goldenManifest}\n#TAMPERED`,
      rungs: fixture.goldenRungs.slice(1),
      bifIndex: { ...fixture.goldenBifIndex, frameCount: 1 },
      subtitles: [],
    });
    assert.equal(broken.passed, false);
    assert.ok(broken.diffs.some((d) => d.artifactKind === 'manifest' && !d.matched));
    assert.ok(broken.diffs.some((d) => d.artifactKind === 'rung' && !d.matched));
    assert.ok(broken.diffs.some((d) => d.artifactKind === 'bif' && !d.matched));
    assert.ok(broken.diffs.some((d) => d.artifactKind === 'subtitle' && !d.matched));
  });

  it('verifies duplicate-submit idempotency and per-stage DLQ recovery', () => {
    const fixture = generateCorpusFixture();
    const pipeline = new LocalIngestionPipeline();

    const idem = pipeline.verifyDuplicateSubmitIdempotency(fixture, 'idem-key-1');
    assert.equal(idem.passed, true);
    assert.equal(idem.firstJobId, idem.duplicateJobId);
    assert.equal(idem.sideEffectCount, 1);

    for (const stage of INGEST_PIPELINE_STAGES) {
      const recovered = pipeline.runStageFaultInjectionAndRecovery(fixture, stage, 2, true);
      assert.equal(recovered.recovered, true);
      assert.equal(recovered.finalStatus, 'completed');
      assert.equal(recovered.attemptsBeforeDlq, 3);
    }
    assert.equal(pipeline.getDlqDepth(), 0);

    const unrecovered = pipeline.runStageFaultInjectionAndRecovery(fixture, 'transcode', 2, false);
    assert.equal(unrecovered.recovered, false);
    assert.equal(unrecovered.finalStatus, 'failed');
    assert.equal(pipeline.getDlqDepth(), 1);
  });

  it('runs end-to-end acceptance, detects performance budget violations, and validates schema', () => {
    const passing = runIngestLocalAcceptance({ generatedAt: '2026-01-01T00:00:00.000Z' });
    assert.equal(passing.passed, true);
    assert.equal(passing.summary.failedChecks, 0);
    assert.ok(passing.performance.realtimeMultiplier < 3);
    assert.equal(isIngestAcceptanceReport(passing), true);
    assert.equal(isIngestAcceptanceReport(null), false);
    assert.equal(isIngestAcceptanceErrorCode(INGEST_ACCEPTANCE_ERROR_CODES.GOLDEN_FILE_MISMATCH), true);
    assert.equal(isIngestAcceptanceErrorCode('UNKNOWN'), false);
    assert.equal(INGEST_ACCEPTANCE_REPORT_SCHEMA.title, 'IngestAcceptanceReport');

    const json = serializeIngestAcceptanceReport(passing);
    assert.ok(json.includes('"schemaVersion": "1.0.0"'));
    const csv = formatIngestAcceptanceCsv(passing);
    assert.ok(csv.startsWith('category,check_id,passed,detail'));

    const failingPerf = runIngestLocalAcceptance({
      measuredElapsedMs: 2_000_000,
      unrecoveredFailureStage: 'package',
    });
    assert.equal(failingPerf.passed, false);
    assert.equal(failingPerf.performance.passed, false);
    assert.equal(failingPerf.summary.failedChecks, 2);

    assert.throws(
      () => validateIngestAcceptanceReportStructure({ invalid: true }),
      (err: unknown) => err instanceof IngestAcceptanceError
        && err.code === INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID,
    );
  });
});
