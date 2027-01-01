/** DynamoDB sort-key prefixes for trickplay and subtitle records under `INGEST_ASSET#`. */
export const INGEST_TRICKPLAY_SUBTITLES_SORT_KEYS = Object.freeze({
  JOB_PREFIX: 'TRICKPLAY_JOB#',
  TRICKPLAY_PREFIX: 'TRICKPLAY_ARTIFACT#',
  SUBTITLE_PREFIX: 'SUBTITLE_TRACK#',
  AUDIT_PREFIX: 'TRICKPLAY_AUDIT#',
  DLQ_PREFIX: 'TRICKPLAY_DLQ#',
} as const);

/** Structured audit event identifiers for trickplay and subtitle workers. */
export const INGEST_TRICKPLAY_SUBTITLES_AUDIT_EVENTS = Object.freeze({
  WORKER_COMPLETED: 'SECURITY_INGEST_TRICKPLAY_SUBTITLES_COMPLETED',
  WORKER_FAILED: 'SECURITY_INGEST_TRICKPLAY_SUBTITLES_FAILED',
} as const);

/** Bounded operational limits and defaults for trickplay and subtitle ingestion. */
export const INGEST_TRICKPLAY_LIMITS = Object.freeze({
  minIntervalSeconds: 1,
  maxIntervalSeconds: 60,
  defaultIntervalSeconds: 10,
  minTileColumns: 1,
  maxTileColumns: 20,
  defaultTileColumns: 5,
  minTileRows: 1,
  maxTileRows: 20,
  defaultTileRows: 5,
  minTileWidth: 80,
  maxTileWidth: 640,
  defaultTileWidth: 320,
  minTileHeight: 45,
  maxTileHeight: 360,
  defaultTileHeight: 180,
  maxSubtitleBytes: 5_242_880,
  defaultSyntheticFrameBytes: 4_096,
} as const);

/** Standard 8-byte BIF magic header (`\\x89BIF\\r\\n\\x1a\\n`) encoded as lowercase hex. */
export const BIF_MAGIC_HEX = '894249460d0a1a0a' as const;

/** BIF specification format version 0. */
export const BIF_FORMAT_VERSION = 0 as const;

/** Fixed BIF binary header size in bytes (64 bytes). */
export const BIF_HEADER_SIZE_BYTES = 64 as const;
