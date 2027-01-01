/** Supported adaptive-streaming packaging container formats. */
export const PACKAGING_FORMATS = Object.freeze({
  HLS: 'hls',
  DASH: 'dash',
  CMAF: 'cmaf',
} as const);

/** Adaptive-streaming packaging container format. */
export type PackagingFormat = (typeof PACKAGING_FORMATS)[keyof typeof PACKAGING_FORMATS];

/** Ordered list of all supported adaptive-streaming packaging container formats. */
export const PACKAGING_FORMAT_LIST: readonly PackagingFormat[] = Object.freeze(
  Object.values(PACKAGING_FORMATS),
);

const PACKAGING_FORMAT_SET: ReadonlySet<unknown> = new Set(Object.values(PACKAGING_FORMATS));

/** Runtime type guard for `PackagingFormat`. */
export const isPackagingFormat = (value: unknown): value is PackagingFormat =>
  PACKAGING_FORMAT_SET.has(value);

/** Supported DRM encryption schemes. */
export const DRM_SYSTEMS = Object.freeze({
  WIDEVINE: 'widevine',
  FAIRPLAY: 'fairplay',
  PLAYREADY: 'playready',
  CLEARKEY: 'clearkey',
} as const);

/** DRM encryption scheme. */
export type DrmSystem = (typeof DRM_SYSTEMS)[keyof typeof DRM_SYSTEMS];

/** Ordered list of all supported DRM encryption schemes. */
export const DRM_SYSTEM_LIST: readonly DrmSystem[] = Object.freeze(
  Object.values(DRM_SYSTEMS),
);

const DRM_SYSTEM_SET: ReadonlySet<unknown> = new Set(Object.values(DRM_SYSTEMS));

/** Runtime type guard for `DrmSystem`. */
export const isDrmSystem = (value: unknown): value is DrmSystem => DRM_SYSTEM_SET.has(value);

/**
 * DRM encryption policy attached to a packaging profile.
 */
export interface DrmPackagingConfig {
  readonly enabled: boolean;
  readonly systems: readonly DrmSystem[];
  readonly keyRotationIntervalSeconds?: number;
}

/**
 * Versioned packaging profile governing segmentation and DRM output.
 */
export interface PackagingProfile {
  readonly schemaVersion: string;
  readonly profileId: string;
  readonly name: string;
  readonly format: PackagingFormat;
  readonly segmentDurationSeconds: number;
  readonly encryptionRequired: boolean;
  readonly drm?: DrmPackagingConfig;
  readonly createdAt: string;
}
