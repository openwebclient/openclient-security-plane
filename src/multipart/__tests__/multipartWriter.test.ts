import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { DocumentAndTtlKvStorePort, KeyValueRecord } from '#src/ports/storagePort';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import {
  MultipartDocumentWriter,
  MultipartWriterError,
  partitionPayloadIntoChunks,
  sweepMultipartOrphans,
  toDocumentPk,
} from '../index.ts';

describe('MultipartDocumentWriter & recovery sweeper', () => {
  let nowSec: number;
  let store: DocumentAndTtlKvStorePort;
  let writer: MultipartDocumentWriter;

  beforeEach(() => {
    nowSec = 1_750_500_000;
    store = createInMemoryDynamoStore(() => nowSec);
    writer = new MultipartDocumentWriter({
      store,
      nowEpochSec: () => nowSec,
      retryPolicy: {
        maxRetries: 2,
        baseBackoffMs: 1,
        maxBackoffMs: 4,
        random: () => 0,
        sleep: async () => undefined,
      },
    });
  });

  it('persists multi-chunk binary payload atomically, reassembles bytes, and cleans obsolete chunks on update', async () => {
    const v1Bytes = new Uint8Array(25);
    for (let i = 0; i < v1Bytes.length; i += 1) v1Bytes[i] = i + 1;

    const r1 = await writer.persist({
      documentId: 'doc-alpha',
      ownerId: 'node-a',
      payload: v1Bytes,
      expectedVersion: 0,
      stateHash: 'hash-v1',
      idempotencyKey: 'idem-v1',
      maxChunkBytes: 10,
    });

    assert.equal(r1.version, 1);
    assert.equal(r1.fencingToken, 1);
    assert.equal(r1.chunkCount, 3);
    assert.equal(r1.totalBytes, 25);
    assert.equal(r1.idempotentReplay, false);
    assert.equal(r1.obsoleteChunksDeleted, 0);

    const readBackV1 = await writer.readDocumentBytes('doc-alpha');
    assert.deepEqual(readBackV1, v1Bytes);

    // Idempotent replay with same idempotencyKey + stateHash
    const replay = await writer.persist({
      documentId: 'doc-alpha',
      ownerId: 'node-a',
      payload: v1Bytes,
      expectedVersion: 0,
      stateHash: 'hash-v1',
      idempotencyKey: 'idem-v1',
      maxChunkBytes: 10,
    });
    assert.equal(replay.idempotentReplay, true);
    assert.equal(replay.version, 1);

    // Update to v2 and verify obsolete v1 chunks are deleted
    const v2Bytes = new Uint8Array([99, 100, 101, 102]);
    const r2 = await writer.persist({
      documentId: 'doc-alpha',
      ownerId: 'node-b',
      payload: v2Bytes,
      expectedVersion: 1,
      stateHash: 'hash-v2',
      idempotencyKey: 'idem-v2',
      maxChunkBytes: 2,
    });

    assert.equal(r2.version, 2);
    assert.equal(r2.fencingToken, 2);
    assert.equal(r2.obsoleteChunksDeleted, 3);
    assert.deepEqual(await writer.readDocumentBytes('doc-alpha'), v2Bytes);
  });

  it('enforces lease conflict and version conflict', async () => {
    const lease = await writer.acquireLease({
      documentId: 'doc-lock',
      ownerId: 'writer-1',
      expectedVersion: 0,
      stateHash: 'h1',
      idempotencyKey: 'k1',
      chunkCount: 2,
      totalBytes: 8,
    });

    await assert.rejects(
      () =>
        writer.acquireLease({
          documentId: 'doc-lock',
          ownerId: 'writer-2',
          expectedVersion: 0,
          stateHash: 'h2',
          idempotencyKey: 'k2',
          chunkCount: 2,
          totalBytes: 8,
        }),
      (err) => err instanceof MultipartWriterError && err.multipartCode === 'LEASE_CONFLICT',
    );

    const renewed = await writer.renewLease(lease, 60);
    assert.equal(renewed.expiresAtEpochSec, nowSec + 60);

    const cleaned = await writer.abort(renewed);
    assert.equal(cleaned, 0);

    await assert.rejects(
      () =>
        writer.acquireLease({
          documentId: 'doc-lock',
          ownerId: 'writer-2',
          expectedVersion: 3,
          stateHash: 'h2',
          idempotencyKey: 'k2',
          chunkCount: 1,
          totalBytes: 4,
        }),
      (err) => err instanceof MultipartWriterError && err.multipartCode === 'VERSION_CONFLICT',
    );
  });

  it('rejects stale fencing tokens after lease expiry and takeover by a new writer', async () => {
    const parts = partitionPayloadIntoChunks(new Uint8Array([1, 2, 3, 4]), 2);
    const leaseA = await writer.acquireLease({
      documentId: 'doc-fence',
      ownerId: 'writer-a',
      expectedVersion: 0,
      stateHash: 'h-a',
      idempotencyKey: 'k-a',
      chunkCount: parts.length,
      totalBytes: 4,
      leaseTtlSec: 10,
    });

    await writer.writePart(leaseA, parts[0]!);

    // Lease expires; writer B takes over with higher monotonic fencingToken
    nowSec += 15;
    const leaseB = await writer.acquireLease({
      documentId: 'doc-fence',
      ownerId: 'writer-b',
      expectedVersion: 0,
      stateHash: 'h-b',
      idempotencyKey: 'k-b',
      chunkCount: parts.length,
      totalBytes: 4,
      leaseTtlSec: 30,
    });
    assert.ok(leaseB.fencingToken > leaseA.fencingToken);

    // Writer A wakes up and attempts to write part 1 or commit with stale fencing token
    await assert.rejects(
      () => writer.writePart(leaseA, parts[1]!),
      (err) =>
        err instanceof MultipartWriterError &&
        (err.multipartCode === 'LEASE_EXPIRED' || err.multipartCode === 'STALE_FENCING_TOKEN'),
    );

    // Even if writer A's local expiry check hadn't fired (e.g. clock skew), store lease fencing check rejects it
    const skewedLeaseA = { ...leaseA, expiresAtEpochSec: nowSec + 100 };
    await assert.rejects(
      () => writer.writePart(skewedLeaseA, parts[1]!),
      (err) => err instanceof MultipartWriterError && err.multipartCode === 'STALE_FENCING_TOKEN',
    );
    await assert.rejects(
      () => writer.commit(skewedLeaseA),
      (err) => err instanceof MultipartWriterError && err.multipartCode === 'STALE_FENCING_TOKEN',
    );

    assert.ok(writer.getMetrics().staleFencingRejects >= 2);
  });

  it('supports idempotent duplicate part retries and rejects conflicting part payloads', async () => {
    const parts = partitionPayloadIntoChunks(new Uint8Array([10, 20, 30, 40]), 2);
    const lease = await writer.acquireLease({
      documentId: 'doc-idem-part',
      ownerId: 'writer-1',
      expectedVersion: 0,
      stateHash: 'h1',
      idempotencyKey: 'k1',
      chunkCount: parts.length,
      totalBytes: 4,
    });

    await writer.writePart(lease, parts[0]!);
    // Duplicate retry of exact same part succeeds idempotently
    await writer.writePart(lease, parts[0]!);

    // Tampered/conflicting part at same index is rejected
    const conflictingPart = { ...parts[0]!, chunkHash: 'different-hash' };
    await assert.rejects(
      () => writer.writePart(lease, conflictingPart),
      (err) => err instanceof MultipartWriterError && err.multipartCode === 'STALE_FENCING_TOKEN',
    );
  });

  it('retries transient throttling errors with bounded backoff and fails cleanly when exhausted', async () => {
    let chunkPutFailures = 0;
    const flakyStore: DocumentAndTtlKvStorePort = {
      getItem: (pk, sk, consistent) => store.getItem(pk, sk, consistent),
      queryByPk: (pk, skPrefix) => store.queryByPk(pk, skPrefix),
      deleteItem: (pk, sk) => store.deleteItem(pk, sk),
      drainExpiredByPrefix: (prefix, ts) => store.drainExpiredByPrefix(prefix, ts),
      putItem: async (record: KeyValueRecord, opts) => {
        if (record.sk.startsWith('CHUNK#') && chunkPutFailures < 2) {
          chunkPutFailures += 1;
          const err = new Error('ProvisionedThroughputExceededException');
          err.name = 'ProvisionedThroughputExceededException';
          throw err;
        }
        return store.putItem(record, opts);
      },
    };

    const flakyWriter = new MultipartDocumentWriter({
      store: flakyStore,
      nowEpochSec: () => nowSec,
      retryPolicy: { maxRetries: 2, baseBackoffMs: 1, maxBackoffMs: 4, random: () => 0, sleep: async () => undefined },
    });

    const result = await flakyWriter.persist({
      documentId: 'doc-retry',
      ownerId: 'w1',
      payload: new Uint8Array([1, 2, 3]),
      expectedVersion: 0,
      stateHash: 'h-retry',
      idempotencyKey: 'k-retry',
    });

    assert.equal(result.version, 1);
    assert.equal(result.metrics.chunkRetries, 2);

    // Now exhaust retries
    const alwaysFailStore: DocumentAndTtlKvStorePort = {
      ...flakyStore,
      putItem: async (record: KeyValueRecord, opts) => {
        if (record.sk.startsWith('CHUNK#')) {
          throw new Error('ThrottlingException');
        }
        return store.putItem(record, opts);
      },
    };

    const failingWriter = new MultipartDocumentWriter({
      store: alwaysFailStore,
      nowEpochSec: () => nowSec,
      retryPolicy: { maxRetries: 1, baseBackoffMs: 1, maxBackoffMs: 2, random: () => 0, sleep: async () => undefined },
    });

    await assert.rejects(
      () =>
        failingWriter.persist({
          documentId: 'doc-exhaust',
          ownerId: 'w1',
          payload: new Uint8Array([1, 2, 3]),
          expectedVersion: 0,
          stateHash: 'h-ex',
          idempotencyKey: 'k-ex',
        }),
      (err) => err instanceof MultipartWriterError && err.multipartCode === 'CHUNK_WRITE_EXHAUSTED',
    );
  });

  it('prevents two concurrent writers from publishing conflicting versions and rejects incomplete commits', async () => {
    const parts = partitionPayloadIntoChunks(new Uint8Array([1, 2, 3, 4]), 2);
    const lease = await writer.acquireLease({
      documentId: 'doc-race',
      ownerId: 'w1',
      expectedVersion: 0,
      stateHash: 'h1',
      idempotencyKey: 'k1',
      chunkCount: parts.length,
      totalBytes: 4,
    });
    await writer.writePart(lease, parts[0]!);

    // Commit before all chunks are written must fail
    await assert.rejects(
      () => writer.commit(lease),
      (err) =>
        err instanceof MultipartWriterError &&
        err.multipartCode === 'INCOMPLETE_UPLOAD' &&
        err.statusCode === 409,
    );

    await writer.writePart(lease, parts[1]!);

    // Simulate a competing commit record already winning version 1
    await store.putItem({ pk: toDocumentPk('doc-race'), sk: 'COMMIT#0000000001', version: 1 }, { ifNotExists: true });

    await assert.rejects(
      () => writer.commit(lease),
      (err) => err instanceof MultipartWriterError && err.multipartCode === 'VERSION_CONFLICT',
    );
  });

  it('recovers crashed mid-upload orphans via dry-run and live sweep without touching committed chunks', async () => {
    // First commit a healthy document
    await writer.persist({
      documentId: 'doc-healthy',
      ownerId: 'w1',
      payload: new Uint8Array([7, 8, 9]),
      expectedVersion: 0,
      stateHash: 'h-ok',
      idempotencyKey: 'k-ok',
      maxChunkBytes: 2,
    });

    // Crash mid-upload on doc-crashed (write 1 of 2 chunks, then expire lease)
    const parts = partitionPayloadIntoChunks(new Uint8Array([1, 2, 3, 4]), 2);
    const crashedLease = await writer.acquireLease({
      documentId: 'doc-crashed',
      ownerId: 'w-crash',
      expectedVersion: 0,
      stateHash: 'h-crash',
      idempotencyKey: 'k-crash',
      chunkCount: parts.length,
      totalBytes: 4,
      leaseTtlSec: 10,
    });
    await writer.writePart(crashedLease, parts[0]!);

    nowSec += 20;

    const dryReport = await sweepMultipartOrphans(
      store,
      { documentIds: ['doc-healthy', 'doc-crashed'], dryRun: true },
      () => nowSec,
    );
    assert.equal(dryReport.dryRun, true);
    assert.equal(dryReport.documentsWithOrphans, 1);
    assert.equal(dryReport.totalOrphansFound, 1);
    assert.equal(dryReport.totalOrphansCleaned, 0);
    assert.equal(dryReport.audits[1]?.action, 'would-clean-orphans');

    const liveReport = await sweepMultipartOrphans(
      store,
      { documentIds: ['doc-healthy', 'doc-crashed'], dryRun: false },
      () => nowSec,
    );
    assert.equal(liveReport.dryRun, false);
    assert.equal(liveReport.totalOrphansCleaned, 1);
    assert.equal(liveReport.audits[0]?.action, 'none');
    assert.equal(liveReport.audits[1]?.action, 'cleaned-orphans');

    // Healthy document remains intact
    assert.deepEqual(await writer.readDocumentBytes('doc-healthy'), new Uint8Array([7, 8, 9]));
  });
});
