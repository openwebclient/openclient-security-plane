import type {
  DrmSystem,
  PackagingFormat,
  PackagingProfile,
  ProbeResult,
  PublishedManifest,
  TranscodeJob,
} from '#contracts/index';

/** Schema version for transcode and packaging fan-out contracts. */
export const INGEST_TRANSCODE_SCHEMA_VERSION = '1.0.0' as const;

/** Canonical frozen error codes for transcode and packaging fan-out. */
export const TRANSCODE_ERROR_CODES = Object.freeze({
  INVALID_INPUT: 'INGEST_TRANSCODE_INVALID_INPUT',
  ASSET_NOT_FOUND: 'INGEST_TRANSCODE_ASSET_NOT_FOUND',
  ASSET_NOT_READY: 'INGEST_TRANSCODE_ASSET_NOT_READY',
  UNSUPPORTED_FORMAT: 'INGEST_TRANSCODE_UNSUPPORTED_FORMAT',
  DRM_CONFIG_INVALID: 'INGEST_TRANSCODE_DRM_CONFIG_INVALID',
  NO_ELIGIBLE_RUNGS: 'INGEST_TRANSCODE_NO_ELIGIBLE_RUNGS',
  PERSISTENCE_FAILED: 'INGEST_TRANSCODE_PERSISTENCE_FAILED',
} as const);

/** Union of canonical transcode/packaging error codes. */
export type TranscodeErrorCode =
  (typeof TRANSCODE_ERROR_CODES)[keyof typeof TRANSCODE_ERROR_CODES];

/** Execution environment mode controlling DRM defaults and validation. */
export const TRANSCODE_MODES = Object.freeze({
  CI: 'ci',
  PROD: 'prod',
} as const);

/** Transcode execution environment mode. */
export type TranscodeMode =
  (typeof TRANSCODE_MODES)[keyof typeof TRANSCODE_MODES];

/** Complexity tier driving per-title bitrate rung scaling. */
export const LADDER_COMPLEXITY_TIERS = Object.freeze({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
} as const);

/** Per-title complexity tier. */
export type LadderComplexityTier =
  (typeof LADDER_COMPLEXITY_TIERS)[keyof typeof LADDER_COMPLEXITY_TIERS];

/** Supported target subtitle formats emitted during packaging. */
export const SUBTITLE_TARGET_FORMATS = Object.freeze({
  WEBVTT: 'webvtt',
  TTML: 'ttml',
} as const);

/** Target subtitle format. */
export type SubtitleTargetFormat =
  (typeof SUBTITLE_TARGET_FORMATS)[keyof typeof SUBTITLE_TARGET_FORMATS];

/** DRM hook configuration input for transcode and packaging fan-out. */
export interface TranscodeDrmRequest {
  readonly mode?: TranscodeMode;
  readonly encryptionRequired?: boolean;
  readonly systems?: readonly DrmSystem[];
  readonly keyId?: string;
  readonly keyRotationIntervalSeconds?: number;
}

/** Input payload for planning and persisting a transcode/packaging fan-out. */
export interface TranscodeFanoutInput {
  readonly tenantId: string;
  readonly assetId: string;
  readonly probeResult: ProbeResult;
  readonly mode?: TranscodeMode;
  readonly packagingFormat?: PackagingFormat;
  readonly complexityTier?: LadderComplexityTier;
  readonly complexityScore?: number;
  readonly isHdr?: boolean;
  readonly segmentDurationSeconds?: number;
  readonly outputPrefixUri?: string;
  readonly priority?: number;
  readonly subtitleTargetFormat?: SubtitleTargetFormat;
  readonly drm?: TranscodeDrmRequest;
  readonly correlationId?: string;
}

/** Normalized audio track encoding plan. */
export interface AudioTrackPlan {
  readonly trackId: string;
  readonly sourceIndex: number;
  readonly codec: string;
  readonly channels: number;
  readonly bitrateKbps: number;
  readonly language: string;
}

/** Normalized subtitle conversion plan. */
export interface SubtitleTrackPlan {
  readonly trackId: string;
  readonly sourceIndex: number;
  readonly sourceCodec: string;
  readonly targetFormat: SubtitleTargetFormat;
  readonly language: string;
  readonly conversionRequired: boolean;
}

/** Audit record capturing deterministic per-title ladder and DRM decisions. */
export interface TranscodeAuditDecision {
  readonly schemaVersion: string;
  readonly assetId: string;
  readonly probeId: string;
  readonly complexityTier: LadderComplexityTier;
  readonly complexityMultiplier: number;
  readonly selectedRungIds: readonly string[];
  readonly skippedRungIds: readonly string[];
  readonly audioTrackIds: readonly string[];
  readonly subtitleTrackIds: readonly string[];
  readonly drmSystems: readonly DrmSystem[];
  readonly decidedAt: string;
}

/** Complete output returned by `IngestTranscodeService.planAndPersistFanout`. */
export interface TranscodeFanoutResult {
  readonly schemaVersion: string;
  readonly job: TranscodeJob;
  readonly packagingProfile: PackagingProfile;
  readonly publishedManifest: PublishedManifest;
  readonly audioTracks: readonly AudioTrackPlan[];
  readonly subtitleTracks: readonly SubtitleTrackPlan[];
  readonly hlsMasterPlaylist: string;
  readonly dashMpdXml: string;
  readonly auditDecision: TranscodeAuditDecision;
}
