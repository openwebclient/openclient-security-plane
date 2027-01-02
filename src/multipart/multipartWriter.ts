import { MS_PER_SECOND } from '#src/constants/time';
import type { DocumentAndTtlKvStorePort } from '#src/ports/storagePort';
import { partitionPayloadIntoChunks, toDocumentPk, validatePersistInput } from './chunking.ts';
import {
  abortMultipartLease,
  acquireMultipartLease,
  renewMultipartLease,
  type AcquireLeaseInput,
} from './leaseManager.ts';
import {
  commitMultipartUpload,
  readMultipartDocumentBytes,
  writeMultipartPart,
} from './partOperations.ts';
import { parseMultipartHeader } from './recordParsers.ts';
import type { RetryPolicyOptions } from './retryPolicy.ts';
import {
  MultipartWriterError,
  type MultipartChunkPart,
  type MultipartHeaderRecord,
  type MultipartLease,
  type MultipartMetrics,
  type PersistMultipartInput,
  type PersistMultipartResult,
} from './types.ts';

/**
 * Construction options for `MultipartDocumentWriter`.
 */
export interface MultipartDocumentWriterOptions {
  readonly store: DocumentAndTtlKvStorePort;
  readonly nowEpochSec?: () => number;
  readonly retryPolicy?: RetryPolicyOptions;
}

/**
 * Transactional multipart document writer with lease ownership, monotonic fencing tokens,
 * idempotent chunk writes, bounded backoff retries, and atomic header/pointer commit.
 */
export class MultipartDocumentWriter {
  private readonly store: DocumentAndTtlKvStorePort;
  private readonly nowEpochSec: () => number;
  private readonly retryPolicy: RetryPolicyOptions;
  private readonly metrics: MultipartMetrics = {
    chunkAttempts: 0,
    chunkRetries: 0,
    leaseConflicts: 0,
    versionConflicts: 0,
    staleFencingRejects: 0,
    leaseExpiries: 0,
    orphansCleaned: 0,
  };

  constructor(options: MultipartDocumentWriterOptions) {
    this.store = options.store;
    this.nowEpochSec = options.nowEpochSec ?? (() => Math.floor(Date.now() / MS_PER_SECOND));
    this.retryPolicy = options.retryPolicy ?? {};
  }

  getMetrics(): Readonly<MultipartMetrics> {
    return Object.freeze({ ...this.metrics });
  }

  async readHeader(documentId: string): Promise<MultipartHeaderRecord | null> {
    if (!documentId.trim()) {
      throw new MultipartWriterError('INVALID_INPUT', 'documentId must be a non-empty string.');
    }

    return parseMultipartHeader(await this.store.getItem(toDocumentPk(documentId), 'HEADER', true));
  }

  async readDocumentBytes(documentId: string): Promise<Uint8Array | null> {
    const header = await this.readHeader(documentId);
    if (!header) return null;

    return readMultipartDocumentBytes(this.store, header);
  }

  async persist(input: PersistMultipartInput): Promise<PersistMultipartResult> {
    const { bytes, maxChunkBytes, leaseTtlSec } = validatePersistInput(input);
    const existingHeader = await this.readHeader(input.documentId);

    if (
      existingHeader &&
      existingHeader.idempotencyKey === input.idempotencyKey &&
      existingHeader.stateHash === input.stateHash
    ) {
      return {
        documentId: existingHeader.documentId,
        uploadId: existingHeader.activeUploadId,
        version: existingHeader.committedVersion,
        fencingToken: existingHeader.fencingToken,
        stateHash: existingHeader.stateHash,
        idempotencyKey: existingHeader.idempotencyKey,
        chunkCount: existingHeader.chunkCount,
        totalBytes: existingHeader.totalBytes,
        idempotentReplay: true,
        obsoleteChunksDeleted: 0,
        metrics: this.getMetrics(),
      };
    }

    const parts = partitionPayloadIntoChunks(bytes, maxChunkBytes);
    const lease = await this.acquireLease({
      documentId: input.documentId,
      ownerId: input.ownerId,
      expectedVersion: input.expectedVersion,
      stateHash: input.stateHash,
      idempotencyKey: input.idempotencyKey,
      chunkCount: parts.length,
      totalBytes: bytes.byteLength,
      leaseTtlSec,
    });

    for (const part of parts) {
      await this.writePart(lease, part);
    }

    const { version, obsoleteChunksDeleted } = await this.commit(lease);

    return {
      documentId: lease.documentId,
      uploadId: lease.uploadId,
      version,
      fencingToken: lease.fencingToken,
      stateHash: lease.stateHash,
      idempotencyKey: lease.idempotencyKey,
      chunkCount: lease.chunkCount,
      totalBytes: lease.totalBytes,
      idempotentReplay: false,
      obsoleteChunksDeleted,
      metrics: this.getMetrics(),
    };
  }

  acquireLease(input: AcquireLeaseInput): Promise<MultipartLease> {
    return acquireMultipartLease(this.store, input, this.nowEpochSec(), this.metrics);
  }

  renewLease(lease: MultipartLease, leaseTtlSec?: number): Promise<MultipartLease> {
    return renewMultipartLease(this.store, lease, this.nowEpochSec(), leaseTtlSec, this.metrics);
  }

  writePart(lease: MultipartLease, part: MultipartChunkPart): Promise<void> {
    return writeMultipartPart(this.store, lease, part, this.nowEpochSec, this.retryPolicy, this.metrics);
  }

  commit(lease: MultipartLease): Promise<{ version: number; obsoleteChunksDeleted: number }> {
    return commitMultipartUpload(this.store, lease, this.nowEpochSec(), this.metrics);
  }

  abort(lease: MultipartLease): Promise<number> {
    return abortMultipartLease(this.store, lease, this.metrics);
  }
}
