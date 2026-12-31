import {
  INGEST_ACCEPTANCE_ERROR_CODES,
  INGEST_ACCEPTANCE_SCHEMA_VERSION,
  INGEST_SCHEMA_VERSION,
  type CorpusFixtureSpec,
  type GeneratedCorpusFixture,
  type GoldenBifIndex,
  type GoldenRungArtifact,
  type GoldenSubtitleArtifact,
  type MediaAsset,
  type PackagingProfile,
  type ProbeResult,
  type TranscodeJob,
} from '#contracts/index';
import { sha256Hex } from '../crypto/index.ts';
import { IngestAcceptanceError } from './IngestAcceptanceError.ts';

/** Reference 10-minute 1080p corpus fixture specification for acceptance testing. */
export const DEFAULT_1080P_CORPUS_SPEC: Readonly<CorpusFixtureSpec> = /*#__PURE__*/ Object.freeze({
  fixtureId: 'fixture-1080p-10min',
  tenantId: 'tenant-local-acceptance',
  title: 'Reference 10-Minute 1080p Acceptance Asset',
  durationMs: 600_000,
  width: 1920,
  height: 1080,
  frameRate: 24,
  audioChannels: 2,
  subtitleLanguages: ['en', 'es'],
  packagingFormat: 'hls',
  rungs: [
    {
      renditionId: '1080p-h264',
      videoCodec: 'avc1.640028',
      audioCodec: 'mp4a.40.2',
      width: 1920,
      height: 1080,
      videoBitrateKbps: 5000,
      audioBitrateKbps: 128,
    },
    {
      renditionId: '720p-h264',
      videoCodec: 'avc1.4d401f',
      audioCodec: 'mp4a.40.2',
      width: 1280,
      height: 720,
      videoBitrateKbps: 2800,
      audioBitrateKbps: 128,
    },
    {
      renditionId: '480p-h264',
      videoCodec: 'avc1.4d401e',
      audioCodec: 'mp4a.40.2',
      width: 854,
      height: 480,
      videoBitrateKbps: 1400,
      audioBitrateKbps: 96,
    },
  ],
} as const);

const FIXED_CREATED_AT = '2026-01-01T00:00:00.000Z';
const SEGMENT_DURATION_MS = 6000;
const BIF_INTERVAL_MS = 10_000;

function validateCorpusSpec(spec: CorpusFixtureSpec): void {
  if (!spec.fixtureId.trim()) {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID,
      message: 'CorpusFixtureSpec "fixtureId" must be a non-empty string.',
      issues: [{ path: 'fixtureId', message: 'Must not be empty' }],
    });
  }

  if (!spec.tenantId.trim()) {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID,
      message: 'CorpusFixtureSpec "tenantId" must be a non-empty string.',
      issues: [{ path: 'tenantId', message: 'Must not be empty' }],
    });
  }

  if (!Number.isInteger(spec.durationMs) || spec.durationMs <= 0) {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID,
      message: 'CorpusFixtureSpec "durationMs" must be a positive integer.',
      issues: [{ path: 'durationMs', message: 'Must be an integer > 0' }],
    });
  }

  if (spec.rungs.length === 0) {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID,
      message: 'CorpusFixtureSpec "rungs" must contain at least one rendition.',
      issues: [{ path: 'rungs', message: 'Must not be empty' }],
    });
  }
}

function buildGoldenRung(
  fixtureId: string,
  durationMs: number,
  renditionId: string,
): GoldenRungArtifact {
  const segmentCount = Math.max(1, Math.ceil(durationMs / SEGMENT_DURATION_MS));
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:6',
    `#EXT-X-TARGETDURATION:${String(Math.ceil(SEGMENT_DURATION_MS / 1000))}`,
    '#EXT-X-PLAYLIST-TYPE:VOD',
  ];

  for (let i = 0; i < segmentCount; i += 1) {
    lines.push(`#EXTINF:${(SEGMENT_DURATION_MS / 1000).toFixed(3)},`);
    lines.push(`${fixtureId}/${renditionId}/seg_${String(i).padStart(4, '0')}.ts`);
  }

  lines.push('#EXT-X-ENDLIST');
  const playlistContent = `${lines.join('\n')}\n`;

  return {
    renditionId,
    playlistContent,
    segmentCount,
    checksumSha256: sha256Hex(playlistContent),
  };
}

function buildGoldenMasterManifest(spec: CorpusFixtureSpec): string {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:6'];

  for (const lang of spec.subtitleLanguages) {
    lines.push(
      `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="${lang}",LANGUAGE="${lang}",URI="subtitles/${lang}.vtt"`,
    );
  }

  for (const rung of spec.rungs) {
    const bandwidth = (rung.videoBitrateKbps + rung.audioBitrateKbps) * 1000;
    const codecs = `${rung.videoCodec},${rung.audioCodec}`;
    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${String(bandwidth)},RESOLUTION=${String(rung.width)}x${String(rung.height)},CODECS="${codecs}",SUBTITLES="subs"`,
    );
    lines.push(`${rung.renditionId}/playlist.m3u8`);
  }

  return `${lines.join('\n')}\n`;
}

function buildGoldenBifIndex(fixtureId: string, durationMs: number): GoldenBifIndex {
  const frameCount = Math.max(1, Math.floor(durationMs / BIF_INTERVAL_MS));
  const payload = JSON.stringify({
    magic: 'BIF0',
    version: 0,
    fixtureId,
    frameCount,
    intervalMs: BIF_INTERVAL_MS,
  });
  return {
    magic: 'BIF0',
    version: 0,
    frameCount,
    intervalMs: BIF_INTERVAL_MS,
    checksumSha256: sha256Hex(payload),
  };
}

function buildGoldenSubtitles(
  fixtureId: string,
  languages: readonly string[],
): readonly GoldenSubtitleArtifact[] {
  return languages.map((language) => {
    const content = [
      'WEBVTT',
      '',
      '00:00:00.000 --> 00:00:04.000',
      `[${language}] ${fixtureId} opening slate`,
      '',
    ].join('\n');
    return {
      language,
      format: 'vtt',
      content,
      checksumSha256: sha256Hex(content),
    };
  });
}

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
    fileSizeBytes: Math.max(1024, Math.floor((spec.durationMs / 1000) * 650_000)),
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
        kind: 'video',
        codec: 'h264',
        width: spec.width,
        height: spec.height,
        frameRate: spec.frameRate,
        bitrateBps: 5_000_000,
      },
      {
        index: 1,
        kind: 'audio',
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
    status: 'queued',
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
    segmentDurationSeconds: SEGMENT_DURATION_MS / 1000,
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
