import { createHash } from 'node:crypto';
import {
  MULTIPART_LIMITS,
  MULTIPART_PARTITION_PREFIX,
  MultipartWriterError,
  type MultipartChunkPart,
  type PersistMultipartInput,
} from './types.ts';

const textEncoder = new TextEncoder();

export function toDocumentPk(documentId: string): string {
  return `${MULTIPART_PARTITION_PREFIX}${documentId}`;
}

export function formatPartSk(uploadId: string, partIndex: number): string {
  return `CHUNK#${uploadId}#${String(partIndex).padStart(6, '0')}`;
}

export function formatCommitSk(version: number): string {
  return `COMMIT#${String(version).padStart(10, '0')}`;
}

export function formatFenceSk(fencingToken: number): string {
  return `FENCE#${String(fencingToken).padStart(10, '0')}`;
}

export function normalizePayloadBytes(payload: Uint8Array | string): Uint8Array {
  return typeof payload === 'string' ? textEncoder.encode(payload) : payload;
}

export function validatePersistInput(input: PersistMultipartInput): {
  bytes: Uint8Array;
  maxChunkBytes: number;
  leaseTtlSec: number;
} {
  if (!input.documentId.trim()) {
    throw new MultipartWriterError('INVALID_INPUT', 'documentId must be a non-empty string.', 400);
  }
  if (!input.ownerId.trim()) {
    throw new MultipartWriterError('INVALID_INPUT', 'ownerId must be a non-empty string.', 400);
  }

  if (!input.stateHash.trim()) {
    throw new MultipartWriterError('INVALID_INPUT', 'stateHash must be a non-empty string.', 400);
  }
  if (!input.idempotencyKey.trim()) {
    throw new MultipartWriterError('INVALID_INPUT', 'idempotencyKey must be a non-empty string.', 400);
  }

  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 0) {
    throw new MultipartWriterError(
      'INVALID_INPUT',
      'expectedVersion must be a non-negative integer.',
      400,
    );
  }

  const maxChunkBytes = input.maxChunkBytes ?? MULTIPART_LIMITS.DEFAULT_MAX_CHUNK_BYTES;
  if (
    !Number.isInteger(maxChunkBytes) ||
    maxChunkBytes <= 0 ||
    maxChunkBytes > MULTIPART_LIMITS.MAX_CHUNK_BYTES
  ) {
    throw new MultipartWriterError(
      'INVALID_INPUT',
      `maxChunkBytes must be an integer between 1 and ${MULTIPART_LIMITS.MAX_CHUNK_BYTES}.`,
      400,
    );
  }

  const leaseTtlSec = input.leaseTtlSec ?? MULTIPART_LIMITS.DEFAULT_LEASE_TTL_SEC;
  if (!Number.isInteger(leaseTtlSec) || leaseTtlSec <= 0) {
    throw new MultipartWriterError('INVALID_INPUT', 'leaseTtlSec must be a positive integer.', 400);
  }

  const bytes = normalizePayloadBytes(input.payload);
  if (bytes.byteLength === 0) {
    throw new MultipartWriterError('INVALID_INPUT', 'payload must not be empty.', 400);
  }

  return { bytes, maxChunkBytes, leaseTtlSec };
}

export function partitionPayloadIntoChunks(
  bytes: Uint8Array,
  maxChunkBytes: number,
): MultipartChunkPart[] {
  if (bytes.byteLength === 0) {
    throw new MultipartWriterError('INVALID_INPUT', 'Cannot partition empty payload.', 400);
  }
  if (!Number.isInteger(maxChunkBytes) || maxChunkBytes <= 0) {
    throw new MultipartWriterError('INVALID_INPUT', 'maxChunkBytes must be a positive integer.', 400);
  }

  const parts: MultipartChunkPart[] = [];
  for (let offset = 0, partIndex = 0; offset < bytes.byteLength; offset += maxChunkBytes, partIndex += 1) {
    const slice = bytes.subarray(offset, Math.min(offset + maxChunkBytes, bytes.byteLength));
    parts.push({
      partIndex,
      bytes: slice,
      chunkHash: createHash('sha256').update(slice).digest('hex'),
    });
  }

  return parts;
}
