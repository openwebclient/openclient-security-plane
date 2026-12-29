import { SecurityDomainError } from '#src/errors/SecurityDomainError';

export const MULTIPART_SCHEMA_VERSION = '1.0.0' as const;

/**
 * Bounds and default timings governing multipart chunking, leases, and retries.
 */
export const MULTIPART_LIMITS = Object.freeze({
  DEFAULT_MAX_CHUNK_BYTES: 256 * 1024,
  MAX_CHUNK_BYTES: 350 * 1024,
  DEFAULT_LEASE_TTL_SEC: 30,
  DEFAULT_MAX_RETRIES: 3,
  DEFAULT_BASE_BACKOFF_MS: 10,
  DEFAULT_MAX_BACKOFF_MS: 250,
  SAFETY_ORPHAN_TTL_SEC: 24 * 60 * 60,
} as const);

export const MULTIPART_PARTITION_PREFIX = 'DOC#' as const;

export type MultipartErrorCode =
  | 'INVALID_INPUT'
  | 'LEASE_CONFLICT'
  | 'VERSION_CONFLICT'
  | 'STALE_FENCING_TOKEN'
  | 'LEASE_EXPIRED'
  | 'CHUNK_WRITE_EXHAUSTED'
  | 'INCOMPLETE_UPLOAD';

/**
 * Typed domain error for transactional multipart document persistence.
 */
export class MultipartWriterError extends SecurityDomainError {
  readonly multipartCode: MultipartErrorCode;
  readonly retryable: boolean;

  constructor(
    multipartCode: MultipartErrorCode,
    message: string,
    statusCode: number,
    retryable = false,
  ) {
    super('MultipartWriterError', multipartCode, message, statusCode);
    this.name = 'MultipartWriterError';
    this.multipartCode = multipartCode;
    this.retryable = retryable;
  }
}

/**
 * Committed header/pointer record stored at `DOC#<documentId>` / `HEADER`.
 */
export interface MultipartHeaderRecord {
  readonly schemaVersion: string;
  readonly documentId: string;
  readonly committedVersion: number;
  readonly fencingToken: number;
  readonly activeUploadId: string;
  readonly stateHash: string;
  readonly idempotencyKey: string;
  readonly chunkCount: number;
  readonly totalBytes: number;
  readonly updatedAtEpochSec: number;
}

/**
 * Exclusive lease record with monotonic fencing token stored at `DOC#<documentId>` / `LEASE`.
 */
export interface MultipartLease {
  readonly schemaVersion: string;
  readonly documentId: string;
  readonly uploadId: string;
  readonly ownerId: string;
  readonly fencingToken: number;
  readonly expectedVersion: number;
  readonly stateHash: string;
  readonly idempotencyKey: string;
  readonly chunkCount: number;
  readonly totalBytes: number;
  readonly acquiredAtEpochSec: number;
  readonly expiresAtEpochSec: number;
}

/**
 * Single deterministic payload chunk with its SHA-256 digest.
 */
export interface MultipartChunkPart {
  readonly partIndex: number;
  readonly bytes: Uint8Array;
  readonly chunkHash: string;
}

/**
 * Input contract for transactional multipart document persistence.
 */
export interface PersistMultipartInput {
  readonly documentId: string;
  readonly ownerId: string;
  readonly payload: Uint8Array | string;
  readonly expectedVersion: number;
  readonly stateHash: string;
  readonly idempotencyKey: string;
  readonly maxChunkBytes?: number;
  readonly leaseTtlSec?: number;
}

/**
 * Operational counters emitted by `MultipartDocumentWriter`.
 */
export interface MultipartMetrics {
  chunkAttempts: number;
  chunkRetries: number;
  leaseConflicts: number;
  versionConflicts: number;
  staleFencingRejects: number;
  leaseExpiries: number;
  orphansCleaned: number;
}

/**
 * Outcome returned after committing or replaying a transactional multipart write.
 */
export interface PersistMultipartResult {
  readonly documentId: string;
  readonly uploadId: string;
  readonly version: number;
  readonly fencingToken: number;
  readonly stateHash: string;
  readonly idempotencyKey: string;
  readonly chunkCount: number;
  readonly totalBytes: number;
  readonly idempotentReplay: boolean;
  readonly obsoleteChunksDeleted: number;
  readonly metrics: Readonly<MultipartMetrics>;
}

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
