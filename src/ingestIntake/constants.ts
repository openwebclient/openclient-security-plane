/** DynamoDB partition prefixes for ingestion intake idempotency and manifest records. */
export const INGEST_INTAKE_PARTITION_PREFIX = Object.freeze({
  IDEMPOTENCY: 'INGEST_IDEM#',
  ASSET: 'INGEST_ASSET#',
} as const);

/** Bounded limits for ingestion intake upload validation and TTLs. */
export const INGEST_INTAKE_LIMITS = Object.freeze({
  minFileSizeBytes: 1,
  maxFileSizeBytes: 5 * 1024 * 1024 * 1024,
  presignTtlSec: 900,
  idempotencyTtlSec: 7 * 86400,
  maxFilenameLength: 255,
  maxIdempotencyKeyLength: 128,
  maxTenantIdLength: 64,
} as const);

/** Allowlisted MIME content types accepted by the ingestion intake pipeline. */
export const ALLOWED_INGEST_CONTENT_TYPES: ReadonlyArray<string> = Object.freeze([
  'video/mp4',
  'video/quicktime',
  'video/x-matroska',
  'video/webm',
  'application/x-mpegurl',
  'audio/mp4',
  'audio/mpeg',
  'text/vtt',
  'application/x-subrip',
  'image/jpeg',
  'image/png',
]);

/** Expected lowercase hex magic-byte prefixes for binary container/media validation. */
export const CONTENT_TYPE_MAGIC_PREFIXES: Readonly<Record<string, ReadonlyArray<string>>> = Object.freeze({
  'video/mp4': Object.freeze(['000000']),
  'video/quicktime': Object.freeze(['000000']),
  'audio/mp4': Object.freeze(['000000']),
  'video/webm': Object.freeze(['1a45dfa3']),
  'video/x-matroska': Object.freeze(['1a45dfa3']),
  'audio/mpeg': Object.freeze(['494433', 'fffb', 'fff3', 'fff2']),
  'image/jpeg': Object.freeze(['ffd8ff']),
  'image/png': Object.freeze(['89504e47']),
});

/** Configurable policy for ingestion intake validation and presigning. */
export interface IngestIntakePolicy {
  readonly maxFileSizeBytes: number;
  readonly presignTtlSec: number;
  readonly idempotencyTtlSec: number;
  readonly allowedContentTypes: ReadonlyArray<string>;
}

/** Default ingestion intake policy aligned with `INGEST_INTAKE_LIMITS`. */
export const INGEST_INTAKE_POLICY_DEFAULTS: IngestIntakePolicy = Object.freeze({
  maxFileSizeBytes: INGEST_INTAKE_LIMITS.maxFileSizeBytes,
  presignTtlSec: INGEST_INTAKE_LIMITS.presignTtlSec,
  idempotencyTtlSec: INGEST_INTAKE_LIMITS.idempotencyTtlSec,
  allowedContentTypes: ALLOWED_INGEST_CONTENT_TYPES,
});
