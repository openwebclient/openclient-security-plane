import type { PackagingFormat } from './packagingProfile.ts';

/**
 * Playable variant entry referenced by a published manifest.
 */
export interface ManifestVariant {
  readonly variantId: string;
  readonly uri: string;
  readonly bandwidthBps: number;
  readonly codecs: string;
  readonly resolution?: string;
}

/**
 * Versioned published manifest emitted at the end of the ingestion pipeline.
 */
export interface PublishedManifest {
  readonly schemaVersion: string;
  readonly manifestId: string;
  readonly assetId: string;
  readonly jobId: string;
  readonly profileId: string;
  readonly format: PackagingFormat;
  readonly masterManifestUri: string;
  readonly variants: readonly ManifestVariant[];
  readonly publishedAt: string;
  readonly ttlSeconds?: number;
}
