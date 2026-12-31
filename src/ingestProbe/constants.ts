import type { IngestProbePolicy } from '#contracts/index';

/** DynamoDB sort-key constants for media probe and DLQ records under `INGEST_ASSET#`. */
export const INGEST_PROBE_SORT_KEYS = Object.freeze({
  PROBE: 'PROBE',
  DLQ_PREFIX: 'PROBE_DLQ#',
} as const);

/** Bounded limits for media probe extraction and policy validation. */
export const INGEST_PROBE_LIMITS = Object.freeze({
  minDurationMs: 1_000,
  maxDurationMs: 12 * 3_600_000,
  maxBitrateBps: 50_000_000,
  loudnessMinLufs: -30,
  loudnessMaxLufs: -10,
  maxTruePeakDbtp: -1,
  maxStreams: 128,
} as const);

/** Canonical allowlisted media container formats. */
export const ALLOWED_PROBE_CONTAINERS: ReadonlyArray<string> = Object.freeze([
  'mp4',
  'mov',
  'matroska',
  'webm',
]);

/** Canonical allowlisted video codecs. */
export const ALLOWED_PROBE_VIDEO_CODECS: ReadonlyArray<string> = Object.freeze([
  'h264',
  'hevc',
  'h265',
  'av1',
  'vp9',
]);

/** Canonical allowlisted audio codecs. */
export const ALLOWED_PROBE_AUDIO_CODECS: ReadonlyArray<string> = Object.freeze([
  'aac',
  'ac3',
  'eac3',
  'opus',
  'flac',
  'mp3',
]);

/** Canonical allowlisted subtitle/caption codecs. */
export const ALLOWED_PROBE_SUBTITLE_CODECS: ReadonlyArray<string> = Object.freeze([
  'webvtt',
  'subrip',
  'srt',
  'mov_text',
  'ass',
]);

/** Color transfer characteristics indicating HDR video streams (PQ / HLG). */
export const HDR_TRANSFER_CHARACTERISTICS: ReadonlyArray<string> = Object.freeze([
  'smpte2084',
  'arib-std-b67',
]);

/** Default media probe policy enforced prior to transcode/packaging. */
export const DEFAULT_INGEST_PROBE_POLICY: IngestProbePolicy = Object.freeze({
  allowedContainers: ALLOWED_PROBE_CONTAINERS,
  allowedVideoCodecs: ALLOWED_PROBE_VIDEO_CODECS,
  allowedAudioCodecs: ALLOWED_PROBE_AUDIO_CODECS,
  allowedSubtitleCodecs: ALLOWED_PROBE_SUBTITLE_CODECS,
  requireVideoStream: true,
  requireAudioStream: true,
  requireSubtitleStream: false,
  requiredSubtitleLanguages: Object.freeze([]),
  maxBitrateBps: INGEST_PROBE_LIMITS.maxBitrateBps,
  minDurationMs: INGEST_PROBE_LIMITS.minDurationMs,
  maxDurationMs: INGEST_PROBE_LIMITS.maxDurationMs,
  loudnessMinLufs: INGEST_PROBE_LIMITS.loudnessMinLufs,
  loudnessMaxLufs: INGEST_PROBE_LIMITS.loudnessMaxLufs,
  maxTruePeakDbtp: INGEST_PROBE_LIMITS.maxTruePeakDbtp,
  quarantineOnPolicyViolation: true,
});
