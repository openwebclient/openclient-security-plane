export type PackagingFormat = 'hls' | 'dash' | 'cmaf';

export type DrmSystem = 'widevine' | 'fairplay' | 'playready' | 'clearkey';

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
