/** Empty object fixture used to test missing required contract fields. */
export const EMPTY_OBJECT_INPUT: Record<string, unknown> = {};

/** Legacy unversioned MediaAsset fixture lacking schemaVersion. */
export const LEGACY_UNVERSIONED_MEDIA_ASSET: Record<string, unknown> = {
  assetId: 'asset_legacy_01',
  tenantId: 'tenant_acme',
  sourceUri: 's3://ingest-raw-bucket/legacy/clip.mp4',
  contentType: 'video/mp4',
  fileSizeBytes: 2048,
  checksumSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  createdAt: '2025-01-01T00:00:00.000Z',
};

/** Incompatible v2 MediaAsset fixture used to test major-version rejection. */
export const INCOMPATIBLE_VERSION_MEDIA_ASSET: Record<string, unknown> = {
  schemaVersion: '2.0.0',
  assetId: 'asset_v2_01',
  tenantId: 'tenant_acme',
  sourceUri: 's3://ingest-raw-bucket/v2/clip.mp4',
  contentType: 'video/mp4',
  fileSizeBytes: 2048,
  checksumSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  createdAt: '2026-12-29T10:00:00.000Z',
};

/** MediaAsset fixture with an unexpected extra property rejected by closed schemas. */
export const INVALID_EXTRA_FIELD_MEDIA_ASSET: Record<string, unknown> = {
  schemaVersion: '1.0.0',
  assetId: 'asset_extra_01',
  tenantId: 'tenant_acme',
  sourceUri: 's3://ingest-raw-bucket/uploads/movie.mp4',
  contentType: 'video/mp4',
  fileSizeBytes: 1024,
  checksumSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  createdAt: '2026-12-29T10:00:00.000Z',
  unexpectedSecretField: 'do-not-allow',
};
