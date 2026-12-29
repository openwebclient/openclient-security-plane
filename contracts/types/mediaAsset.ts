/**
 * Versioned source media asset contract entering the ingestion pipeline.
 */
export interface MediaAsset {
  readonly schemaVersion: string;
  readonly assetId: string;
  readonly tenantId: string;
  readonly sourceUri: string;
  readonly contentType: string;
  readonly fileSizeBytes: number;
  readonly checksumSha256: string;
  readonly createdAt: string;
  readonly title?: string;
  readonly tags?: readonly string[];
}
