import {
  INGEST_SCHEMA_VERSION,
  type IngestError,
  type MediaAsset,
  type PackagingProfile,
  type ProbeResult,
  type PublishedManifest,
  type TranscodeJob,
} from '../types/index.ts';

/** Canonical valid MediaAsset fixture. */
export const VALID_MEDIA_ASSET: MediaAsset = {
  schemaVersion: INGEST_SCHEMA_VERSION,
  assetId: 'asset_01J9XYZ',
  tenantId: 'tenant_acme',
  sourceUri: 's3://ingest-raw-bucket/uploads/movie.mp4',
  contentType: 'video/mp4',
  fileSizeBytes: 104857600,
  checksumSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  createdAt: '2026-12-29T10:00:00.000Z',
  title: 'Sample Feature Film',
  tags: ['4k', 'hdr'],
};

/** Canonical valid ProbeResult fixture. */
export const VALID_PROBE_RESULT: ProbeResult = {
  schemaVersion: INGEST_SCHEMA_VERSION,
  assetId: 'asset_01J9XYZ',
  probeId: 'probe_01J9XYZ',
  containerFormat: 'mov,mp4,m4a,3gp,3g2,mj2',
  durationMs: 120000,
  fileSizeBytes: 104857600,
  streams: [
    {
      index: 0,
      kind: 'video',
      codec: 'h264',
      bitrateBps: 8000000,
      width: 1920,
      height: 1080,
      frameRate: 23.976,
    },
    {
      index: 1,
      kind: 'audio',
      codec: 'aac',
      bitrateBps: 192000,
      channels: 2,
      language: 'en',
    },
  ],
  probedAt: '2026-12-29T10:01:00.000Z',
};

/** Canonical valid TranscodeJob fixture. */
export const VALID_TRANSCODE_JOB: TranscodeJob = {
  schemaVersion: INGEST_SCHEMA_VERSION,
  jobId: 'job_01J9XYZ',
  assetId: 'asset_01J9XYZ',
  probeId: 'probe_01J9XYZ',
  status: 'queued',
  outputPrefixUri: 's3://ingest-encoded-bucket/asset_01J9XYZ/job_01J9XYZ/',
  renditions: [
    {
      renditionId: '1080p',
      videoCodec: 'h264',
      audioCodec: 'aac',
      width: 1920,
      height: 1080,
      videoBitrateKbps: 5000,
      audioBitrateKbps: 192,
    },
  ],
  priority: 50,
  createdAt: '2026-12-29T10:02:00.000Z',
};

/** Canonical valid PackagingProfile fixture. */
export const VALID_PACKAGING_PROFILE: PackagingProfile = {
  schemaVersion: INGEST_SCHEMA_VERSION,
  profileId: 'prof_cmaf_drm',
  name: 'CMAF Multi-DRM 6s',
  format: 'cmaf',
  segmentDurationSeconds: 6,
  encryptionRequired: true,
  drm: {
    enabled: true,
    systems: ['widevine', 'fairplay'],
    keyRotationIntervalSeconds: 3600,
  },
  createdAt: '2026-12-29T09:00:00.000Z',
};

/** Canonical valid PublishedManifest fixture. */
export const VALID_PUBLISHED_MANIFEST: PublishedManifest = {
  schemaVersion: INGEST_SCHEMA_VERSION,
  manifestId: 'man_01J9XYZ',
  assetId: 'asset_01J9XYZ',
  jobId: 'job_01J9XYZ',
  profileId: 'prof_cmaf_drm',
  format: 'cmaf',
  masterManifestUri: 'https://cdn.example.com/assets/asset_01J9XYZ/master.m3u8',
  variants: [
    {
      variantId: '1080p',
      uri: 'https://cdn.example.com/assets/asset_01J9XYZ/1080p/index.m3u8',
      bandwidthBps: 5192000,
      codecs: 'avc1.640028,mp4a.40.2',
      resolution: '1920x1080',
    },
  ],
  publishedAt: '2026-12-29T10:15:00.000Z',
  ttlSeconds: 300,
};

/** Canonical valid IngestError fixture. */
export const VALID_INGEST_ERROR: IngestError = {
  schemaVersion: INGEST_SCHEMA_VERSION,
  errorId: 'err_01J9XYZ',
  stage: 'probe',
  code: 'CORRUPT_CONTAINER',
  message: 'Moov atom missing from MP4 container',
  retryable: false,
  occurredAt: '2026-12-29T10:01:30.000Z',
  assetId: 'asset_01J9XYZ',
};
