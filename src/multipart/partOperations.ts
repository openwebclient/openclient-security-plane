import { createHash } from 'node:crypto';
import {
  ConditionalWriteConflictError,
  type DocumentAndTtlKvStorePort,
} from '#src/ports/storagePort';
import { formatCommitSk, formatPartSk, toDocumentPk } from './chunking.ts';
import { assertMultipartLeaseOwnership } from './leaseManager.ts';
import { parseMultipartChunk, parseMultipartHeader } from './recordParsers.ts';
import { executeWithBackoff, type RetryPolicyOptions } from './retryPolicy.ts';
import {
  MULTIPART_LIMITS,
  MULTIPART_SCHEMA_VERSION,
  MultipartWriterError,
  type MultipartChunkPart,
  type MultipartHeaderRecord,
  type MultipartLease,
  type MultipartMetrics,
} from './types.ts';

export async function readMultipartDocumentBytes(
  store: DocumentAndTtlKvStorePort,
  header: MultipartHeaderRecord,
): Promise<Uint8Array> {
  const pk = toDocumentPk(header.documentId);
  const records = await store.queryByPk(pk, `CHUNK#${header.activeUploadId}#`);
  const chunks = records
    .map(parseMultipartChunk)
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((a, b) => a.partIndex - b.partIndex);

  if (chunks.length !== header.chunkCount) {
    throw new MultipartWriterError(
      'INCOMPLETE_UPLOAD',
      `Document "${header.documentId}" expected ${header.chunkCount} chunks, found ${chunks.length}.`,
      500,
    );
  }

  const buffers: Buffer[] = [];
  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i];
    if (!chunk || chunk.partIndex !== i) {
      throw new MultipartWriterError(
        'INCOMPLETE_UPLOAD',
        `Missing chunk index ${i} for "${header.documentId}".`,
        500,
      );
    }

    const decoded = Buffer.from(chunk.payloadBase64, 'base64');
    if (createHash('sha256').update(decoded).digest('hex') !== chunk.chunkHash) {
      throw new MultipartWriterError('INCOMPLETE_UPLOAD', `Chunk hash mismatch at index ${i}.`, 500);
    }
    buffers.push(decoded);
  }

  return new Uint8Array(Buffer.concat(buffers));
}

export async function writeMultipartPart(
  store: DocumentAndTtlKvStorePort,
  lease: MultipartLease,
  part: MultipartChunkPart,
  nowEpochSec: () => number,
  retryPolicy: RetryPolicyOptions,
  metrics: MultipartMetrics,
): Promise<void> {
  const pk = toDocumentPk(lease.documentId);
  const sk = formatPartSk(lease.uploadId, part.partIndex);

  try {
    await executeWithBackoff(
      async () => {
        const now = nowEpochSec();
        await assertMultipartLeaseOwnership(store, lease, now, metrics);
        metrics.chunkAttempts += 1;

        try {
          await store.putItem(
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
            const existing = parseMultipartChunk(await store.getItem(pk, sk, true));
            if (
              existing &&
              existing.uploadId === lease.uploadId &&
              existing.fencingToken === lease.fencingToken &&
              existing.chunkHash === part.chunkHash
            ) {
              return;
            }

            metrics.staleFencingRejects += 1;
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
        ...retryPolicy,
        onRetry: (attempt, delayMs, err) => {
          metrics.chunkRetries += 1;
          retryPolicy.onRetry?.(attempt, delayMs, err);
        },
      },
    );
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

export async function commitMultipartUpload(
  store: DocumentAndTtlKvStorePort,
  lease: MultipartLease,
  now: number,
  metrics: MultipartMetrics,
): Promise<{ version: number; obsoleteChunksDeleted: number }> {
  await assertMultipartLeaseOwnership(store, lease, now, metrics);

  const pk = toDocumentPk(lease.documentId);
  const chunkRecords = await store.queryByPk(pk, `CHUNK#${lease.uploadId}#`);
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

  const prevHeader = parseMultipartHeader(await store.getItem(pk, 'HEADER', true));
  const prevVersion = prevHeader?.committedVersion ?? 0;

  if (prevVersion !== lease.expectedVersion) {
    metrics.versionConflicts += 1;
    throw new MultipartWriterError(
      'VERSION_CONFLICT',
      `Expected version ${lease.expectedVersion}, but committed version is ${prevVersion}.`,
      409,
    );
  }

  const nextVersion = prevVersion + 1;
  try {
    await store.putItem(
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
      metrics.versionConflicts += 1;
      throw new MultipartWriterError('VERSION_CONFLICT', `Concurrent commit won version ${nextVersion}.`, 409);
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

  await store.putItem({ pk, sk: 'HEADER', ...nextHeader });
  await store.deleteItem(pk, 'LEASE');

  let obsoleteChunksDeleted = 0;
  if (prevHeader && prevHeader.activeUploadId !== lease.uploadId) {
    const obsolete = await store.queryByPk(pk, `CHUNK#${prevHeader.activeUploadId}#`);
    for (const record of obsolete) {
      await store.deleteItem(pk, record.sk);
      obsoleteChunksDeleted += 1;
    }
    metrics.orphansCleaned += obsoleteChunksDeleted;
  }

  return { version: nextVersion, obsoleteChunksDeleted };
}
