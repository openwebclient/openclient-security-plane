import { SecurityDomainError, type ErrorDescriptor } from '#src/errors/SecurityDomainError';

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

/** Exhaustive coupled registry mapping every `MultipartErrorCode` to its HTTP status and default message. */
export const MULTIPART_ERROR_REGISTRY: Readonly<Record<MultipartErrorCode, ErrorDescriptor>> = Object.freeze({
  INVALID_INPUT: Object.freeze({ httpStatus: 400, defaultMessage: 'Invalid multipart upload input.' }),
  LEASE_CONFLICT: Object.freeze({ httpStatus: 409, defaultMessage: 'Multipart upload lease conflict.' }),
  VERSION_CONFLICT: Object.freeze({ httpStatus: 409, defaultMessage: 'Multipart upload version conflict.' }),
  STALE_FENCING_TOKEN: Object.freeze({ httpStatus: 409, defaultMessage: 'Stale multipart fencing token.' }),
  LEASE_EXPIRED: Object.freeze({ httpStatus: 409, defaultMessage: 'Multipart upload lease expired.' }),
  CHUNK_WRITE_EXHAUSTED: Object.freeze({ httpStatus: 503, defaultMessage: 'Multipart chunk write failed after retries.' }),
  INCOMPLETE_UPLOAD: Object.freeze({ httpStatus: 409, defaultMessage: 'Multipart upload is incomplete.' }),
});

/**
 * Typed domain error for transactional multipart document persistence.
 */
export class MultipartWriterError extends SecurityDomainError {
  readonly multipartCode: MultipartErrorCode;
  readonly retryable: boolean;

  constructor(
    multipartCode: MultipartErrorCode,
    message: string = MULTIPART_ERROR_REGISTRY[multipartCode].defaultMessage,
    retryable = false,
  ) {
    super('MultipartWriterError', multipartCode, message, MULTIPART_ERROR_REGISTRY[multipartCode].httpStatus);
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
