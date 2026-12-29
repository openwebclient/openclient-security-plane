/**
 * Options controlling the expired-lease / orphan chunk recovery sweeper.
 */
export interface RecoverySweepOptions {
  readonly documentIds: readonly string[];
  readonly dryRun?: boolean;
}

/**
 * Per-document audit record emitted by `sweepMultipartOrphans`.
 */
export interface RecoveryDocumentAudit {
  readonly documentId: string;
  readonly action: 'none' | 'would-clean-orphans' | 'cleaned-orphans';
  readonly activeUploadId: string | null;
  readonly activeLeaseUploadId: string | null;
  readonly orphanChunkKeys: readonly string[];
  readonly cleanedCount: number;
}

/**
 * Aggregated audit report returned by `sweepMultipartOrphans`.
 */
export interface RecoverySweepReport {
  readonly schemaVersion: string;
  readonly dryRun: boolean;
  readonly scannedDocuments: number;
  readonly documentsWithOrphans: number;
  readonly totalOrphansFound: number;
  readonly totalOrphansCleaned: number;
  readonly audits: readonly RecoveryDocumentAudit[];
}
