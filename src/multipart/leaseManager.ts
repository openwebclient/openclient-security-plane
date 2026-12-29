import { generateOpaqueToken } from '#src/crypto/tokenUtils';
import {
  ConditionalWriteConflictError,
  type DocumentAndTtlKvStorePort,
} from '#src/ports/storagePort';
import { formatFenceSk, toDocumentPk } from './chunking.ts';
import { parseMultipartHeader, parseMultipartLease } from './recordParsers.ts';
import {
  MULTIPART_LIMITS,
  MULTIPART_SCHEMA_VERSION,
  MultipartWriterError,
  type MultipartLease,
  type MultipartMetrics,
} from './types.ts';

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

export async function assertMultipartLeaseOwnership(
  store: DocumentAndTtlKvStorePort,
  lease: MultipartLease,
  nowEpochSec: number,
  metrics: MultipartMetrics,
): Promise<void> {
  if (nowEpochSec >= lease.expiresAtEpochSec) {
    metrics.leaseExpiries += 1;
    throw new MultipartWriterError(
      'LEASE_EXPIRED',
      `Lease for upload ${lease.uploadId} expired at ${lease.expiresAtEpochSec}.`,
      409,
    );
  }

  const pk = toDocumentPk(lease.documentId);
  const currentLease = parseMultipartLease(await store.getItem(pk, 'LEASE', true));

  if (!currentLease) {
    const header = parseMultipartHeader(await store.getItem(pk, 'HEADER', true));
    if (header && header.fencingToken > lease.fencingToken) {
      metrics.staleFencingRejects += 1;
      throw new MultipartWriterError(
        'STALE_FENCING_TOKEN',
        `Fencing token ${lease.fencingToken} is stale (current ${header.fencingToken}).`,
        409,
      );
    }

    metrics.leaseExpiries += 1;
    throw new MultipartWriterError('LEASE_EXPIRED', `Lease for upload ${lease.uploadId} no longer exists.`, 409);
  }

  if (
    currentLease.fencingToken !== lease.fencingToken ||
    currentLease.uploadId !== lease.uploadId ||
    currentLease.ownerId !== lease.ownerId
  ) {
    metrics.staleFencingRejects += 1;
    throw new MultipartWriterError(
      'STALE_FENCING_TOKEN',
      `Stale fencing token ${lease.fencingToken}; active token is ${currentLease.fencingToken}.`,
      409,
    );
  }
}

export async function acquireMultipartLease(
  store: DocumentAndTtlKvStorePort,
  input: AcquireLeaseInput,
  now: number,
  metrics: MultipartMetrics,
): Promise<MultipartLease> {
  const pk = toDocumentPk(input.documentId);
  const leaseTtlSec = input.leaseTtlSec ?? MULTIPART_LIMITS.DEFAULT_LEASE_TTL_SEC;

  const header = parseMultipartHeader(await store.getItem(pk, 'HEADER', true));
  const currentVersion = header?.committedVersion ?? 0;

  if (currentVersion !== input.expectedVersion) {
    metrics.versionConflicts += 1;
    throw new MultipartWriterError(
      'VERSION_CONFLICT',
      `Expected version ${input.expectedVersion}, but committed version is ${currentVersion}.`,
      409,
    );
  }

  const existingLease = parseMultipartLease(await store.getItem(pk, 'LEASE', true));
  if (existingLease && existingLease.expiresAtEpochSec > now) {
    metrics.leaseConflicts += 1;
    throw new MultipartWriterError(
      'LEASE_CONFLICT',
      `Active lease held by "${existingLease.ownerId}" (upload ${existingLease.uploadId}).`,
      409,
    );
  }

  const fenceRecord = await store.getItem(pk, 'FENCE', true);
  const highestFence = typeof fenceRecord?.['highestToken'] === 'number' ? fenceRecord['highestToken'] : 0;
  const fencingToken = Math.max(header?.fencingToken ?? 0, highestFence) + 1;

  try {
    await store.putItem(
      { pk, sk: formatFenceSk(fencingToken), fencingToken, ownerId: input.ownerId, acquiredAtEpochSec: now },
      { ifNotExists: true },
    );
  } catch (err: unknown) {
    if (err instanceof ConditionalWriteConflictError) {
      metrics.leaseConflicts += 1;
      throw new MultipartWriterError('LEASE_CONFLICT', 'Concurrent fencing token allocation conflict.', 409);
    }
    throw err;
  }

  await store.putItem({ pk, sk: 'FENCE', highestToken: fencingToken });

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
    await store.putItem({ pk, sk: 'LEASE', ttl: expiresAtEpochSec, ...lease }, { ifNotExists: true });
  } catch (err: unknown) {
    if (err instanceof ConditionalWriteConflictError) {
      metrics.leaseConflicts += 1;
      throw new MultipartWriterError('LEASE_CONFLICT', 'Lease already acquired by another writer.', 409);
    }
    throw err;
  }

  return lease;
}

export async function renewMultipartLease(
  store: DocumentAndTtlKvStorePort,
  lease: MultipartLease,
  now: number,
  leaseTtlSec: number | undefined,
  metrics: MultipartMetrics,
): Promise<MultipartLease> {
  await assertMultipartLeaseOwnership(store, lease, now, metrics);

  const ttlSec = leaseTtlSec ?? MULTIPART_LIMITS.DEFAULT_LEASE_TTL_SEC;
  const expiresAtEpochSec = now + ttlSec;
  const renewed: MultipartLease = { ...lease, expiresAtEpochSec };

  await store.putItem({ pk: toDocumentPk(lease.documentId), sk: 'LEASE', ttl: expiresAtEpochSec, ...renewed });
  return renewed;
}

export async function abortMultipartLease(
  store: DocumentAndTtlKvStorePort,
  lease: MultipartLease,
  metrics: MultipartMetrics,
): Promise<number> {
  const pk = toDocumentPk(lease.documentId);
  const currentLease = parseMultipartLease(await store.getItem(pk, 'LEASE', true));

  if (
    currentLease &&
    currentLease.uploadId === lease.uploadId &&
    currentLease.fencingToken === lease.fencingToken
  ) {
    await store.deleteItem(pk, 'LEASE');
  }

  const chunks = await store.queryByPk(pk, `CHUNK#${lease.uploadId}#`);
  for (const chunk of chunks) {
    await store.deleteItem(pk, chunk.sk);
  }
  metrics.orphansCleaned += chunks.length;

  return chunks.length;
}
