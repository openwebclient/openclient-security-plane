/** Canonical elementary media stream kinds discovered during probing. */
export const MEDIA_STREAM_KINDS = Object.freeze({
  VIDEO: 'video',
  AUDIO: 'audio',
  SUBTITLE: 'subtitle',
  DATA: 'data',
} as const);

export type MediaStreamKind = (typeof MEDIA_STREAM_KINDS)[keyof typeof MEDIA_STREAM_KINDS];

const VALID_MEDIA_STREAM_KINDS: ReadonlySet<string> = new Set(Object.values(MEDIA_STREAM_KINDS));

/** Runtime guard checking whether a value is a valid `MediaStreamKind`. */
export function isMediaStreamKind(value: unknown): value is MediaStreamKind {
  return typeof value === 'string' && VALID_MEDIA_STREAM_KINDS.has(value);
}

/**
 * Individual elementary stream discovered during media probing.
 */
export interface MediaStreamInfo {
  readonly index: number;
  readonly kind: MediaStreamKind;
  readonly codec: string;
  readonly bitrateBps?: number;
  readonly width?: number;
  readonly height?: number;
  readonly frameRate?: number;
  readonly channels?: number;
  readonly language?: string;
}

/**
 * Versioned media probe result produced after inspecting a MediaAsset.
 */
export interface ProbeResult {
  readonly schemaVersion: string;
  readonly assetId: string;
  readonly probeId: string;
  readonly containerFormat: string;
  readonly durationMs: number;
  readonly fileSizeBytes: number;
  readonly streams: readonly MediaStreamInfo[];
  readonly probedAt: string;
}
