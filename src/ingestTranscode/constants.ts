import { LADDER_COMPLEXITY_TIERS, type LadderComplexityTier } from './contracts.ts';

/** DynamoDB sort-key prefixes for transcode, packaging, and DLQ records under `INGEST_ASSET#`. */
export const INGEST_TRANSCODE_SORT_KEYS = Object.freeze({
  JOB_PREFIX: 'TRANSCODE_JOB#',
  MANIFEST_PREFIX: 'PACKAGED_MANIFEST#',
  PROFILE_PREFIX: 'PACKAGING_PROFILE#',
  AUDIT_PREFIX: 'TRANSCODE_AUDIT#',
  DLQ_PREFIX: 'TRANSCODE_DLQ#',
} as const);

/** Structured audit event identifiers for transcode and packaging fan-out. */
export const INGEST_TRANSCODE_AUDIT_EVENTS = Object.freeze({
  FANOUT_PLANNED: 'SECURITY_INGEST_TRANSCODE_PLANNED',
  FANOUT_FAILED: 'SECURITY_INGEST_TRANSCODE_FAILED',
} as const);

/** Bounded operational limits and defaults for transcode/packaging fan-out. */
export const INGEST_TRANSCODE_LIMITS = Object.freeze({
  minSegmentDurationSeconds: 2,
  maxSegmentDurationSeconds: 10,
  defaultSegmentDurationSeconds: 6,
  minPriority: 1,
  maxPriority: 100,
  defaultPriority: 50,
  minComplexityScore: 0.1,
  maxComplexityScore: 2.0,
  defaultManifestTtlSeconds: 300,
  defaultKeyRotationIntervalSeconds: 86_400,
} as const);

/** Base video ladder rung specification prior to complexity scaling. */
export interface BaseLadderRung {
  readonly rungId: string;
  readonly width: number;
  readonly height: number;
  readonly baseVideoBitrateKbps: number;
  readonly audioBitrateKbps: number;
}

/** Deterministic CMAF/fMP4 video ladder rungs ordered from lowest to highest bitrate. */
export const DEFAULT_CMAF_VIDEO_RUNGS: readonly BaseLadderRung[] = Object.freeze([
  { rungId: '240p', width: 426, height: 240, baseVideoBitrateKbps: 400, audioBitrateKbps: 96 },
  { rungId: '360p', width: 640, height: 360, baseVideoBitrateKbps: 800, audioBitrateKbps: 128 },
  { rungId: '480p', width: 854, height: 480, baseVideoBitrateKbps: 1_400, audioBitrateKbps: 128 },
  { rungId: '720p', width: 1_280, height: 720, baseVideoBitrateKbps: 2_800, audioBitrateKbps: 128 },
  { rungId: '1080p', width: 1_920, height: 1_080, baseVideoBitrateKbps: 5_000, audioBitrateKbps: 192 },
  { rungId: '2160p', width: 3_840, height: 2_160, baseVideoBitrateKbps: 12_000, audioBitrateKbps: 192 },
]);

/** Bitrate scaling multipliers per complexity tier. */
export const COMPLEXITY_MULTIPLIERS: Readonly<Record<LadderComplexityTier, number>> = Object.freeze({
  [LADDER_COMPLEXITY_TIERS.LOW]: 0.78,
  [LADDER_COMPLEXITY_TIERS.MEDIUM]: 1.0,
  [LADDER_COMPLEXITY_TIERS.HIGH]: 1.25,
});

/** Deterministic non-secret ClearKey key identifier used in CI mode. */
export const DEFAULT_CI_DRM_KEY_ID = 'clearkey-ci-default-kid' as const;
