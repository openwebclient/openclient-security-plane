/** Schema version for trickplay and subtitle ingestion contracts. */
export const INGEST_TRICKPLAY_SUBTITLES_SCHEMA_VERSION = '1.0.0' as const;

/** Canonical frozen error codes for trickplay and subtitle ingestion workers. */
export const TRICKPLAY_SUBTITLE_ERROR_CODES = Object.freeze({
  INVALID_INPUT: 'INGEST_TRICKPLAY_SUBTITLES_INVALID_INPUT',
  ASSET_NOT_FOUND: 'INGEST_TRICKPLAY_SUBTITLES_ASSET_NOT_FOUND',
  ASSET_NOT_READY: 'INGEST_TRICKPLAY_SUBTITLES_ASSET_NOT_READY',
  UNSUPPORTED_SUBTITLE_FORMAT: 'INGEST_TRICKPLAY_SUBTITLES_UNSUPPORTED_SUBTITLE_FORMAT',
  MALFORMED_SUBTITLE: 'INGEST_TRICKPLAY_SUBTITLES_MALFORMED_SUBTITLE',
  INVALID_LANGUAGE_TAG: 'INGEST_TRICKPLAY_SUBTITLES_INVALID_LANGUAGE_TAG',
  TRICKPLAY_CONFIG_INVALID: 'INGEST_TRICKPLAY_SUBTITLES_TRICKPLAY_CONFIG_INVALID',
  PERSISTENCE_FAILED: 'INGEST_TRICKPLAY_SUBTITLES_PERSISTENCE_FAILED',
} as const);

/** Union of canonical trickplay/subtitle ingestion error codes. */
export type TrickplaySubtitleErrorCode =
  (typeof TRICKPLAY_SUBTITLE_ERROR_CODES)[keyof typeof TRICKPLAY_SUBTITLE_ERROR_CODES];

/** Execution environment mode for trickplay and subtitle workers. */
export const TRICKPLAY_MODES = Object.freeze({
  CI: 'ci',
  PROD: 'prod',
} as const);

/** Execution environment mode. */
export type TrickplayMode = (typeof TRICKPLAY_MODES)[keyof typeof TRICKPLAY_MODES];

/** Supported input subtitle formats. */
export const SUBTITLE_SOURCE_FORMATS = Object.freeze({
  SRT: 'srt',
  ASS: 'ass',
  SSA: 'ssa',
  WEBVTT: 'webvtt',
} as const);

/** Input subtitle format. */
export type SubtitleSourceFormat =
  (typeof SUBTITLE_SOURCE_FORMATS)[keyof typeof SUBTITLE_SOURCE_FORMATS];

/** Supported trickplay output artifact formats. */
export const TRICKPLAY_OUTPUT_FORMATS = Object.freeze({
  BIF: 'bif',
  SPRITE_VTT: 'sprite_vtt',
  BOTH: 'both',
} as const);

/** Trickplay output artifact format. */
export type TrickplayOutputFormat =
  (typeof TRICKPLAY_OUTPUT_FORMATS)[keyof typeof TRICKPLAY_OUTPUT_FORMATS];

/** Configuration for trickplay BIF and sprite-sheet thumbnail generation. */
export interface TrickplayConfig {
  readonly intervalSeconds?: number;
  readonly tileColumns?: number;
  readonly tileRows?: number;
  readonly tileWidth?: number;
  readonly tileHeight?: number;
  readonly outputFormat?: TrickplayOutputFormat;
}

/** Input subtitle track payload to normalize to WebVTT and tag with BCP-47. */
export interface SubtitleTrackInput {
  readonly trackId?: string;
  readonly sourceIndex?: number;
  readonly sourceFormat: SubtitleSourceFormat;
  readonly language?: string;
  readonly label?: string;
  readonly forced?: boolean;
  readonly sdh?: boolean;
  readonly rawContent: string;
}

/** Input payload for trickplay and subtitle ingestion workers. */
export interface TrickplaySubtitlesInput {
  readonly tenantId: string;
  readonly assetId: string;
  readonly probeResult: import('#contracts/index').ProbeResult;
  readonly mode?: TrickplayMode;
  readonly outputPrefixUri?: string;
  readonly trickplay?: TrickplayConfig;
  readonly subtitles?: readonly SubtitleTrackInput[];
  readonly correlationId?: string;
}

/** Single thumbnail frame coordinate inside a sprite sheet and WebVTT cue. */
export interface TrickplayFrameCue {
  readonly index: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly spriteSheetUri: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Deterministic BIF index entry mapping frame timestamp to byte offset/size. */
export interface BifIndexEntry {
  readonly timestampMs: number;
  readonly offsetBytes: number;
  readonly sizeBytes: number;
}

/** Generated trickplay BIF and/or WebVTT sprite-sheet artifact. */
export interface TrickplayArtifact {
  readonly schemaVersion: string;
  readonly artifactId: string;
  readonly assetId: string;
  readonly probeId: string;
  readonly outputFormat: TrickplayOutputFormat;
  readonly intervalSeconds: number;
  readonly tileWidth: number;
  readonly tileHeight: number;
  readonly tileColumns: number;
  readonly tileRows: number;
  readonly frameCount: number;
  readonly spriteSheetCount: number;
  readonly bifUri?: string;
  readonly bifHeaderHex?: string;
  readonly bifEntries: readonly BifIndexEntry[];
  readonly thumbnailVttUri?: string;
  readonly thumbnailVttContent?: string;
  readonly frameCues: readonly TrickplayFrameCue[];
  readonly createdAt: string;
}

/** Normalized WebVTT subtitle track with validated BCP-47 language tag. */
export interface NormalizedSubtitleTrack {
  readonly schemaVersion: string;
  readonly trackId: string;
  readonly sourceFormat: SubtitleSourceFormat;
  readonly targetFormat: 'webvtt';
  readonly language: string;
  readonly bcp47Tag: string;
  readonly label: string;
  readonly forced: boolean;
  readonly sdh: boolean;
  readonly cueCount: number;
  readonly outputUri: string;
  readonly vttContent: string;
  readonly conversionRequired: boolean;
}

/** Audit record capturing deterministic trickplay and subtitle decisions. */
export interface TrickplaySubtitlesAuditRecord {
  readonly schemaVersion: string;
  readonly assetId: string;
  readonly probeId: string;
  readonly mode: TrickplayMode;
  readonly outputFormat: TrickplayOutputFormat;
  readonly trickplayFrameCount: number;
  readonly subtitleTrackIds: readonly string[];
  readonly languageTags: readonly string[];
  readonly decidedAt: string;
}

/** Complete output returned by `IngestTrickplaySubtitlesService.processAndPersist`. */
export interface TrickplaySubtitlesResult {
  readonly schemaVersion: string;
  readonly jobId: string;
  readonly assetId: string;
  readonly trickplay: TrickplayArtifact;
  readonly subtitles: readonly NormalizedSubtitleTrack[];
  readonly auditRecord: TrickplaySubtitlesAuditRecord;
}
