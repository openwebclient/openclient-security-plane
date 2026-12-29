export type MediaStreamKind = 'video' | 'audio' | 'subtitle' | 'data';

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
