import {
  INGEST_ACCEPTANCE_SCHEMA_VERSION,
  INGEST_SCHEMA_VERSION,
  MEDIA_STREAM_KINDS,
  TRANSCODE_JOB_STATUSES,
  type CorpusFixtureSpec,
  type GeneratedCorpusFixture,
  type MediaAsset,
  type PackagingProfile,
  type ProbeResult,
  type TranscodeJob,
} from '#contracts/index';
import { MS_PER_SECOND } from '#src/constants/time';
import { sha256Hex } from '../crypto/index.ts';
import { DEFAULT_1080P_CORPUS_SPEC, validateCorpusSpec } from './corpusSpec.ts';
import {
  SEGMENT_DURATION_MS,
  buildGoldenBifIndex,
  buildGoldenMasterManifest,
  buildGoldenRung,
  buildGoldenSubtitles,
} from './goldenArtifactsBuilder.ts';

export { DEFAULT_1080P_CORPUS_SPEC } from './corpusSpec.ts';

const FIXED_CREATED_AT = '2026-01-01T00:00:00.000Z';

/**
 * Generates a deterministic corpus fixture including typed ingestion contracts
 * and golden-file artifacts (master manifest, rungs, BIF index, and subtitles).
 */
export function generateCorpusFixture(
  spec: CorpusFixtureSpec = DEFAULT_1080P_CORPUS_SPEC,
): GeneratedCorpusFixture {
  validateCorpusSpec(spec);

  const assetId = `asset-${spec.fixtureId}`;
  const probeId = `probe-${spec.fixtureId}`;
  const jobId = `job-${spec.fixtureId}`;
  const profileId = `profile-${spec.fixtureId}`;
  const sourceSeed = JSON.stringify({
    fixtureId: spec.fixtureId,
    durationMs: spec.durationMs,
    width: spec.width,
    height: spec.height,
  });

  const asset: MediaAsset = {
    schemaVersion: INGEST_SCHEMA_VERSION,
    assetId,
    tenantId: spec.tenantId,
    sourceUri: `s3://ingest-source/${spec.tenantId}/${spec.fixtureId}/source.mp4`,
    contentType: 'video/mp4',
    fileSizeBytes: Math.max(1024, Math.floor((spec.durationMs / MS_PER_SECOND) * 650_000)),
    checksumSha256: sha256Hex(sourceSeed),
    createdAt: FIXED_CREATED_AT,
    title: spec.title,
    tags: ['local-acceptance', `${String(spec.height)}p`],
  };

  const probe: ProbeResult = {
    schemaVersion: INGEST_SCHEMA_VERSION,
    assetId,
    probeId,
    containerFormat: 'mp4',
    durationMs: spec.durationMs,
    fileSizeBytes: asset.fileSizeBytes,
    streams: [
      {
        index: 0,
        kind: MEDIA_STREAM_KINDS.VIDEO,
        codec: 'h264',
        width: spec.width,
        height: spec.height,
        frameRate: spec.frameRate,
        bitrateBps: 5_000_000,
      },
      {
        index: 1,
        kind: MEDIA_STREAM_KINDS.AUDIO,
        codec: 'aac',
        channels: spec.audioChannels,
        bitrateBps: 128_000,
        language: 'und',
      },
    ],
    probedAt: FIXED_CREATED_AT,
  };

  const transcodeJob: TranscodeJob = {
    schemaVersion: INGEST_SCHEMA_VERSION,
    jobId,
    assetId,
    probeId,
    status: TRANSCODE_JOB_STATUSES.QUEUED,
    outputPrefixUri: `s3://ingest-packaged/${spec.tenantId}/${spec.fixtureId}/`,
    renditions: spec.rungs,
    priority: 1,
    createdAt: FIXED_CREATED_AT,
  };

  const packagingProfile: PackagingProfile = {
    schemaVersion: INGEST_SCHEMA_VERSION,
    profileId,
    name: `${spec.packagingFormat.toUpperCase()} Local Acceptance Profile`,
    format: spec.packagingFormat,
    segmentDurationSeconds: SEGMENT_DURATION_MS / MS_PER_SECOND,
    encryptionRequired: false,
    createdAt: FIXED_CREATED_AT,
  };

  const goldenManifest = buildGoldenMasterManifest(spec);
  const goldenRungs = spec.rungs.map((rung) =>
    buildGoldenRung(spec.fixtureId, spec.durationMs, rung.renditionId),
  );
  const goldenBifIndex = buildGoldenBifIndex(spec.fixtureId, spec.durationMs);
  const goldenSubtitles = buildGoldenSubtitles(spec.fixtureId, spec.subtitleLanguages);

  return {
    schemaVersion: INGEST_ACCEPTANCE_SCHEMA_VERSION,
    fixtureId: spec.fixtureId,
    asset,
    probe,
    transcodeJob,
    packagingProfile,
    goldenManifest,
    goldenManifestChecksumSha256: sha256Hex(goldenManifest),
    goldenRungs,
    goldenBifIndex,
    goldenSubtitles,
  };
}
