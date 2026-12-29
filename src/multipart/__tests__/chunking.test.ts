import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MULTIPART_LIMITS,
  MultipartWriterError,
  partitionPayloadIntoChunks,
  validatePersistInput,
  type PersistMultipartInput,
} from '../index.ts';

function makeValidInput(overrides: Partial<PersistMultipartInput> = {}): PersistMultipartInput {
  return {
    documentId: 'doc-1',
    ownerId: 'writer-1',
    payload: new Uint8Array([1, 2, 3, 4]),
    expectedVersion: 0,
    stateHash: 'sha256-abc',
    idempotencyKey: 'idem-1',
    ...overrides,
  };
}

describe('multipart chunking and input validation', () => {
  it('validates and normalizes string and binary inputs', () => {
    const res = validatePersistInput(makeValidInput({ payload: 'hello' }));
    assert.equal(res.bytes.byteLength, 5);
    assert.equal(res.maxChunkBytes, MULTIPART_LIMITS.DEFAULT_MAX_CHUNK_BYTES);
    assert.equal(res.leaseTtlSec, MULTIPART_LIMITS.DEFAULT_LEASE_TTL_SEC);
  });

  it('rejects empty or malformed inputs with INVALID_INPUT', () => {
    const invalidCases: Array<Partial<PersistMultipartInput>> = [
      { documentId: '   ' },
      { ownerId: '' },
      { stateHash: '' },
      { idempotencyKey: ' ' },
      { expectedVersion: -1 },
      { expectedVersion: 1.5 },
      { maxChunkBytes: 0 },
      { maxChunkBytes: MULTIPART_LIMITS.MAX_CHUNK_BYTES + 1 },
      { leaseTtlSec: 0 },
      { payload: new Uint8Array(0) },
      { payload: '' },
    ];

    for (const bad of invalidCases) {
      assert.throws(
        () => validatePersistInput(makeValidInput(bad)),
        (err) => err instanceof MultipartWriterError && err.multipartCode === 'INVALID_INPUT' && err.statusCode === 400,
      );
    }
  });

  it('partitions payload deterministically into bounded chunks with sha256 hashes', () => {
    const payload = new Uint8Array(10);
    payload.set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

    const parts = partitionPayloadIntoChunks(payload, 4);
    assert.equal(parts.length, 3);
    assert.deepEqual(Array.from(parts[0]?.bytes ?? []), [0, 1, 2, 3]);
    assert.deepEqual(Array.from(parts[1]?.bytes ?? []), [4, 5, 6, 7]);
    assert.deepEqual(Array.from(parts[2]?.bytes ?? []), [8, 9]);
    assert.equal(parts[0]?.partIndex, 0);
    assert.equal(parts[1]?.partIndex, 1);
    assert.equal(parts[2]?.partIndex, 2);
    assert.equal(parts[0]?.chunkHash.length, 64);
  });
});
