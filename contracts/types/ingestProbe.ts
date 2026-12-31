import type { IngestError } from './ingestError.ts';
import type { IngestManifestRecord } from './ingestIntake.ts';
import type { ProbeResult } from './probeResult.ts';

/** Schema version for media probe and policy validation records. */
export const INGEST_PROBE_SCHEMA_VERSION = '1.0.0' as const;

/** Canonical frozen error codes for media probe extraction and policy validation. */
export const INGEST_PROBE_ERROR_CODES = Object.freeze({
  INVALID_INPUT: 'INGEST_PROBE_INVALID_INPUT',
  ASSET_NOT_FOUND: 'INGEST_PROBE_ASSET_NOT_FOUND',
  ASSET_NOT_READY: 'INGEST_PROBE_ASSET_NOT_READY',
  MALFORMED_FFPROBE: 'INGEST_PROBE_MALFORMED_FFPROBE',
  UNSUPPORTED_CONTAINER: 'INGEST_PROBE_UNSUPPORTED_CONTAINER',
  UNSUPPORTED_CODEC: 'INGEST_PROBE_UNSUPPORTED_CODEC',
  POLICY_VIOLATION: 'INGEST_PROBE_POLICY_VIOLATION',
  CORRUPT_MEDIA: 'INGEST_PROBE_CORRUPT_MEDIA',
} as const);

/** Union of canonical ingestion probe error codes. */
export type IngestProbeErrorCode =
  (typeof INGEST_PROBE_ERROR_CODES)[keyof typeof INGEST_PROBE_ERROR_CODES];

/** Canonical frozen policy validation decisions for a probed media asset. */
export const INGEST_PROBE_DECISIONS = Object.freeze({
  PASSED: 'passed',
  REJECTED: 'rejected',
  QUARANTINED: 'quarantined',
} as const);

/** Outcome decision of media probe policy validation. */
export type IngestProbeDecision =
  (typeof INGEST_PROBE_DECISIONS)[keyof typeof INGEST_PROBE_DECISIONS];

/** Raw `ffprobe` container format block (`-show_format`). */
export interface FfprobeRawFormat {
  readonly format_name: string;
  readonly duration?: string | number;
  readonly size?: string | number;
  readonly bit_rate?: string | number;
  readonly tags?: Readonly<Record<string, string>>;
}

/** Raw `ffprobe` elementary stream block (`-show_streams`). */
export interface FfprobeRawStream {
  readonly index: number;
  readonly codec_type: string;
  readonly codec_name: string;
  readonly bit_rate?: string | number;
  readonly width?: number;
  readonly height?: number;
  readonly r_frame_rate?: string;
  readonly avg_frame_rate?: string;
  readonly channels?: number;
  readonly duration?: string | number;
  readonly color_transfer?: string;
  readonly color_primaries?: string;
  readonly color_space?: string;
  readonly tags?: Readonly<Record<string, string>>;
}

/** Raw `ffprobe` JSON output payload (`-print_format json -show_format -show_streams`). */
export interface FfprobeRawOutput {
  readonly format: FfprobeRawFormat;
  readonly streams: ReadonlyArray<FfprobeRawStream>;
}

/** Extracted HDR signaling metadata discovered during media probing. */
export interface IngestProbeHdrInfo {
  readonly isHdr: boolean;
  readonly transfer?: string;
  readonly primaries?: string;
  readonly colorSpace?: string;
}

/** Extracted or supplied audio loudness metrics (EBU R128 / ITU-R BS.1770). */
export interface IngestProbeLoudnessInfo {
  readonly integratedLufs: number;
  readonly truePeakDbtp?: number;
  readonly loudnessRangeLu?: number;
}

/** Configurable media probe policy enforced prior to transcoding. */
export interface IngestProbePolicy {
  readonly allowedContainers: ReadonlyArray<string>;
  readonly allowedVideoCodecs: ReadonlyArray<string>;
  readonly allowedAudioCodecs: ReadonlyArray<string>;
  readonly allowedSubtitleCodecs: ReadonlyArray<string>;
  readonly requireVideoStream: boolean;
  readonly requireAudioStream: boolean;
  readonly requireSubtitleStream: boolean;
  readonly requiredSubtitleLanguages: ReadonlyArray<string>;
  readonly maxBitrateBps: number;
  readonly minDurationMs: number;
  readonly maxDurationMs: number;
  readonly loudnessMinLufs: number;
  readonly loudnessMaxLufs: number;
  readonly maxTruePeakDbtp: number;
  readonly quarantineOnPolicyViolation: boolean;
}

/** Individual policy violation recorded during media probe validation. */
export interface IngestProbePolicyViolation {
  readonly code: IngestProbeErrorCode;
  readonly rule: string;
  readonly message: string;
  readonly actual?: string;
  readonly expected?: string;
}

/** Input payload for probing and validating an ingested media asset. */
export interface IngestProbeValidateInput {
  readonly tenantId: string;
  readonly assetId: string;
  readonly ffprobeOutput: FfprobeRawOutput;
  readonly loudness?: IngestProbeLoudnessInfo;
  readonly policy?: Partial<IngestProbePolicy>;
  readonly correlationId?: string;
}

/** Persisted media probe and policy validation record. */
export interface IngestProbeRecord {
  readonly schemaVersion: string;
  readonly probeId: string;
  readonly assetId: string;
  readonly tenantId: string;
  readonly decision: IngestProbeDecision;
  readonly probeResult: ProbeResult;
  readonly hdr: IngestProbeHdrInfo;
  readonly loudness?: IngestProbeLoudnessInfo;
  readonly violations: ReadonlyArray<IngestProbePolicyViolation>;
  readonly dlqRouted: boolean;
  readonly ingestError?: IngestError;
  readonly probedAt: string;
}

/** Response returned by `IngestProbeService.probeAndValidate` and `POST /v1/ingest/probe/validate`. */
export interface IngestProbeValidateResult {
  readonly schemaVersion: string;
  readonly record: IngestProbeRecord;
  readonly manifest: IngestManifestRecord;
  readonly passed: boolean;
  readonly quarantined: boolean;
}
