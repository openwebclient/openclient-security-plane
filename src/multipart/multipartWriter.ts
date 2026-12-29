import { createHash } from 'node:crypto';
import { generateOpaqueToken } from '#src/crypto/tokenUtils';
import {
  ConditionalWriteConflictError,
  type DocumentAndTtlKvStorePort,
} from '#src/ports/storagePort';
import {
  formatCommitSk,
  formatFenceSk,
  formatPartSk,
  partitionPayloadIntoChunks,
  toDocumentPk,
  validatePersistInput,
} from './chunking.ts';
import {
  parseMultipartChunk,
  parseMultipartHeader,
  parseMultipartLease,
} from './recordParsers.ts';
import { executeWithBackoff, type RetryPolicyOptions } from './retryPolicy.ts';
import {
  MULTIPART_LIMITS,
  MULTIPART_SCHEMA_VERSION,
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
 * Parameters required to acquire an exclusive multipart upload lease.
 */
export interface AcquireLeaseInput {
  readonly documentId: string;
  readonly ownerId: string;
  readonly expectedVersion: number;
  readonly stateHash: string;
  readonly idempotencyKey: string;
  readonly chunkCount: number;
  readonly totalBytes: number;
  readonly leaseTtlSec?: number;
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
    this.nowEpochSec = options.nowEpochSec ?? (() => Math.floor(Date.now() / 1000));
    this.retryPolicy = options.retryPolicy ?? {};
  }

  getMetrics(): Readonly<MultipartMetrics> {
    return Object.freeze({ ...this.metrics });
  }

  async readHeader(documentId: string): Promise<MultipartHeaderRecord | null> {
    if (!documentId.trim()) {
      throw new MultipartWriterError('INVALID_INPUT', 'documentId must be a non-empty string.', 400);
    }

    return parseMultipartHeader(await this.store.getItem(toDocumentPk(documentId), 'HEADER', true));
  }

  async readDocumentBytes(documentId: string): Promise<Uint8Array | null> {
    const header = await this.readHeader(documentId);
    if (!header) return null;

    const pk = toDocumentPk(documentId);
    const records = await this.store.queryByPk(pk, `CHUNK#${header.activeUploadId}#`);
    const chunks = records
      .map(parseMultipartChunk)
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .sort((a, b) => a.partIndex - b.partIndex);

    if (chunks.length !== header.chunkCount) {
      throw new MultipartWriterError(
        'INCOMPLETE_UPLOAD',
        `Document "${documentId}" expected ${header.chunkCount} chunks, found ${chunks.length}.`,
        500,
      );
    }

    const buffers: Buffer[] = [];
    for (let i = 0; i < chunks.length; i += 1) {
      const chunk = chunks[i];
      if (!chunk || chunk.partIndex !== i) {
        throw new MultipartWriterError('INCOMPLETE_UPLOAD', `Missing chunk index ${i} for "${documentId}".`, 500);
      }

      const decoded = Buffer.from(chunk.payloadBase64, 'base64');
      if (createHash('sha256').update(decoded).digest('hex') !== chunk.chunkHash) {
        throw new MultipartWriterError('INCOMPLETE_UPLOAD', `Chunk hash mismatch at index ${i}.`, 500);
      }
      buffers.push(decoded);
    }

    return new Uint8Array(Buffer.concat(buffers));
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

  async acquireLease(input: AcquireLeaseInput): Promise<MultipartLease> {
    const now = this.nowEpochSec();
    const pk = toDocumentPk(input.documentId);
    const leaseTtlSec = input.leaseTtlSec ?? MULTIPART_LIMITS.DEFAULT_LEASE_TTL_SEC;

    const header = parseMultipartHeader(await this.store.getItem(pk, 'HEADER', true));
    const currentVersion = header?.committedVersion ?? 0;
    if (currentVersion !== input.expectedVersion) {
      this.metrics.versionConflicts += 1;
      throw new MultipartWriterError(
        'VERSION_CONFLICT',
        `Expected version ${input.expectedVersion}, but committed version is ${currentVersion}.`,
        409,
      );
    }

    const existingLease = parseMultipartLease(await this.store.getItem(pk, 'LEASE', true));
    if (existingLease && existingLease.expiresAtEpochSec > now) {
      this.metrics.leaseConflicts += 1;
      throw new MultipartWriterError(
        'LEASE_CONFLICT',
        `Active lease held by "${existingLease.ownerId}" (upload ${existingLease.uploadId}).`,
        409,
      );
    }

    const fenceRecord = await this.store.getItem(pk, 'FENCE', true);
    const highestFence = typeof fenceRecord?.['highestToken'] === 'number' ? fenceRecord['highestToken'] : 0;
    const fencingToken = Math.max(header?.fencingToken ?? 0, highestFence) + 1;

    try {
      await this.store.putItem(
        { pk, sk: formatFenceSk(fencingToken), fencingToken, ownerId: input.ownerId, acquiredAtEpochSec: now },
        { ifNotExists: true },
      );
    } catch (err: unknown) {
      if (err instanceof ConditionalWriteConflictError) {
        this.metrics.leaseConflicts += 1;
        throw new MultipartWriterError('LEASE_CONFLICT', 'Concurrent fencing token allocation conflict.', 409);
      }
      throw err;
    }

    await this.store.putItem({ pk, sk: 'FENCE', highestToken: fencingToken });

    const uploadId = generateOpaqueToken(16);
    const expiresAtEpochSec = now + leaseTtlSec;
    const lease: MultipartLease = {
      schemaVersion: MULTIPART_SCHEMA_VERSION,
      documentId: input.documentId,
      uploadId,
      ownerId: input.ownerId,
      fencingToken,
      expectedVersion: input.expectedVersion,
      stateHash: input.stateHash,
      idempotencyKey: input.idempotencyKey,
      chunkCount: input.chunkCount,
      totalBytes: input.totalBytes,
      acquiredAtEpochSec: now,
      expiresAtEpochSec,
    };

    try {
      await this.store.putItem({ pk, sk: 'LEASE', ttl: expiresAtEpochSec, ...lease }, { ifNotExists: true });
    } catch (err: unknown) {
      if (err instanceof ConditionalWriteConflictError) {
        this.metrics.leaseConflicts += 1;
        throw new MultipartWriterError('LEASE_CONFLICT', 'Lease already acquired by another writer.', 409);
      }
      throw err;
    }

    return lease;
  }

  async renewLease(lease: MultipartLease, leaseTtlSec?: number): Promise<MultipartLease> {
    const now = this.nowEpochSec();
    await this.assertLeaseOwnership(lease, now);

    const ttlSec = leaseTtlSec ?? MULTIPART_LIMITS.DEFAULT_LEASE_TTL_SEC;
    const expiresAtEpochSec = now + ttlSec;
    const renewed: MultipartLease = { ...lease, expiresAtEpochSec };

    await this.store.putItem({ pk: toDocumentPk(lease.documentId), sk: 'LEASE', ttl: expiresAtEpochSec, ...renewed });
    return renewed;
  }

  async writePart(lease: MultipartLease, part: MultipartChunkPart): Promise<void> {
    const pk = toDocumentPk(lease.documentId);
    const sk = formatPartSk(lease.uploadId, part.partIndex);

    try {
      const { retries } = await executeWithBackoff(
        async () => {
          const now = this.nowEpochSec();
          await this.assertLeaseOwnership(lease, now);
          this.metrics.chunkAttempts += 1;

          try {
            await this.store.putItem(
              {
                pk,
                sk,
                schemaVersion: MULTIPART_SCHEMA_VERSION,
                documentId: lease.documentId,
                uploadId: lease.uploadId,
                fencingToken: lease.fencingToken,
                partIndex: part.partIndex,
                chunkHash: part.chunkHash,
                payloadBase64: Buffer.from(part.bytes).toString('base64'),
                byteLength: part.bytes.byteLength,
                ttl: now + MULTIPART_LIMITS.SAFETY_ORPHAN_TTL_SEC,
              },
              { ifNotExists: true },
            );
          } catch (err: unknown) {
            if (err instanceof ConditionalWriteConflictError) {
              const existing = parseMultipartChunk(await this.store.getItem(pk, sk, true));
              if (
                existing &&
                existing.uploadId === lease.uploadId &&
                existing.fencingToken === lease.fencingToken &&
                existing.chunkHash === part.chunkHash
              ) {
                return;
              }

              this.metrics.staleFencingRejects += 1;
              throw new MultipartWriterError(
                'STALE_FENCING_TOKEN',
                `Part ${part.partIndex} conflicts with existing write.`,
                409,
              );
            }
            throw err;
          }
        },
        {
          ...this.retryPolicy,
          onRetry: (attempt, delayMs, err) => {
            this.metrics.chunkRetries += 1;
            this.retryPolicy.onRetry?.(attempt, delayMs, err);
          },
        },
      );
      void retries;
    } catch (err: unknown) {
      if (err instanceof MultipartWriterError) {
        throw err;
      }
      const message = err instanceof Error ? err.message : String(err);
      throw new MultipartWriterError(
        'CHUNK_WRITE_EXHAUSTED',
        `Chunk ${part.partIndex} write failed after retries: ${message}`,
        503,
      );
    }
  }

  async commit(lease: MultipartLease): Promise<{ version: number; obsoleteChunksDeleted: number }> {
    const now = this.nowEpochSec();
    await this.assertLeaseOwnership(lease, now);

    const pk = toDocumentPk(lease.documentId);
    const chunkRecords = await this.store.queryByPk(pk, `CHUNK#${lease.uploadId}#`);
    const parts = chunkRecords
      .map(parseMultipartChunk)
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

    if (parts.length !== lease.chunkCount) {
      throw new MultipartWriterError(
        'INCOMPLETE_UPLOAD',
        `Cannot commit upload ${lease.uploadId}: expected ${lease.chunkCount} chunks, found ${parts.length}.`,
        409,
      );
    }

    const prevHeader = parseMultipartHeader(await this.store.getItem(pk, 'HEADER', true));
    const prevVersion = prevHeader?.committedVersion ?? 0;

    if (prevVersion !== lease.expectedVersion) {
      this.metrics.versionConflicts += 1;
      throw new MultipartWriterError(
        'VERSION_CONFLICT',
        `Expected version ${lease.expectedVersion}, but committed version is ${prevVersion}.`,
        409,
      );
    }

    const nextVersion = prevVersion + 1;
    try {
      await this.store.putItem(
        {
          pk,
          sk: formatCommitSk(nextVersion),
          version: nextVersion,
          uploadId: lease.uploadId,
          fencingToken: lease.fencingToken,
          stateHash: lease.stateHash,
          committedAtEpochSec: now,
        },
        { ifNotExists: true },
      );
    } catch (err: unknown) {
      if (err instanceof ConditionalWriteConflictError) {
        this.metrics.versionConflicts += 1;
        throw new MultipartWriterError(
          'VERSION_CONFLICT',
          `Concurrent commit won version ${nextVersion}.`,
          409,
        );
      }
      throw err;
    }

    const nextHeader: MultipartHeaderRecord = {
      schemaVersion: MULTIPART_SCHEMA_VERSION,
      documentId: lease.documentId,
      committedVersion: nextVersion,
      fencingToken: lease.fencingToken,
      activeUploadId: lease.uploadId,
      stateHash: lease.stateHash,
      idempotencyKey: lease.idempotencyKey,
      chunkCount: lease.chunkCount,
      totalBytes: lease.totalBytes,
      updatedAtEpochSec: now,
    };

    await this.store.putItem({ pk, sk: 'HEADER', ...nextHeader });
    await this.store.deleteItem(pk, 'LEASE');

    let obsoleteChunksDeleted = 0;
    if (prevHeader && prevHeader.activeUploadId !== lease.uploadId) {
      const obsolete = await this.store.queryByPk(pk, `CHUNK#${prevHeader.activeUploadId}#`);
      for (const record of obsolete) {
        await this.store.deleteItem(pk, record.sk);
        obsoleteChunksDeleted += 1;
      }
      this.metrics.orphansCleaned += obsoleteChunksDeleted;
    }

    return { version: nextVersion, obsoleteChunksDeleted };
  }

  async abort(lease: MultipartLease): Promise<number> {
    const pk = toDocumentPk(lease.documentId);
    const currentLease = parseMultipartLease(await this.store.getItem(pk, 'LEASE', true));
    if (
      currentLease &&
      currentLease.uploadId === lease.uploadId &&
      currentLease.fencingToken === lease.fencingToken
    ) {
      await this.store.deleteItem(pk, 'LEASE');
    }

    const chunks = await this.store.queryByPk(pk, `CHUNK#${lease.uploadId}#`);
    for (const chunk of chunks) {
      await this.store.deleteItem(pk, chunk.sk);
    }
    this.metrics.orphansCleaned += chunks.length;

    return chunks.length;
  }

  private async assertLeaseOwnership(lease: MultipartLease, nowEpochSec: number): Promise<void> {
    if (nowEpochSec >= lease.expiresAtEpochSec) {
      this.metrics.leaseExpiries += 1;
      throw new MultipartWriterError(
        'LEASE_EXPIRED',
        `Lease for upload ${lease.uploadId} expired at ${lease.expiresAtEpochSec}.`,
        409,
      );
    }

    const pk = toDocumentPk(lease.documentId);
    const currentLease = parseMultipartLease(await this.store.getItem(pk, 'LEASE', true));
    if (!currentLease) {
      const header = parseMultipartHeader(await this.store.getItem(pk, 'HEADER', true));
      if (header && header.fencingToken > lease.fencingToken) {
        this.metrics.staleFencingRejects += 1;
        throw new MultipartWriterError(
          'STALE_FENCING_TOKEN',
          `Fencing token ${lease.fencingToken} is stale (current ${header.fencingToken}).`,
          409,
        );
      }

      this.metrics.leaseExpiries += 1;
      throw new MultipartWriterError('LEASE_EXPIRED', `Lease for upload ${lease.uploadId} no longer exists.`, 409);
    }

    if (
      currentLease.fencingToken !== lease.fencingToken ||
      currentLease.uploadId !== lease.uploadId ||
      currentLease.ownerId !== lease.ownerId
    ) {
      this.metrics.staleFencingRejects += 1;
      throw new MultipartWriterError(
        'STALE_FENCING_TOKEN',
        `Stale fencing token ${lease.fencingToken}; active token is ${currentLease.fencingToken}.`,
        409,
      );
    }
  }
}
