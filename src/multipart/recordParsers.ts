import type { KeyValueRecord } from '#src/ports/storagePort';
import type { MultipartHeaderRecord, MultipartLease } from './types.ts';

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

export function parseMultipartHeader(record: KeyValueRecord | null): MultipartHeaderRecord | null {
  if (!record) return null;

  const schemaVersion = record['schemaVersion'];
  const documentId = record['documentId'];
  const committedVersion = record['committedVersion'];
  const fencingToken = record['fencingToken'];
  const activeUploadId = record['activeUploadId'];

  const stateHash = record['stateHash'];
  const idempotencyKey = record['idempotencyKey'];
  const chunkCount = record['chunkCount'];
  const totalBytes = record['totalBytes'];
  const updatedAtEpochSec = record['updatedAtEpochSec'];

  if (
    !isNonEmptyString(schemaVersion) ||
    !isNonEmptyString(documentId) ||
    !isNonNegativeInt(committedVersion) ||
    !isNonNegativeInt(fencingToken) ||
    !isNonEmptyString(activeUploadId) ||
    !isNonEmptyString(stateHash) ||
    !isNonEmptyString(idempotencyKey) ||
    !isNonNegativeInt(chunkCount) ||
    !isNonNegativeInt(totalBytes) ||
    !isNonNegativeInt(updatedAtEpochSec)
  ) {
    return null;
  }

  return {
    schemaVersion,
    documentId,
    committedVersion,
    fencingToken,
    activeUploadId,
    stateHash,
    idempotencyKey,
    chunkCount,
    totalBytes,
    updatedAtEpochSec,
  };
}

export function parseMultipartLease(record: KeyValueRecord | null): MultipartLease | null {
  if (!record) return null;

  const schemaVersion = record['schemaVersion'];
  const documentId = record['documentId'];
  const uploadId = record['uploadId'];
  const ownerId = record['ownerId'];

  const fencingToken = record['fencingToken'];
  const expectedVersion = record['expectedVersion'];
  const stateHash = record['stateHash'];
  const idempotencyKey = record['idempotencyKey'];

  const chunkCount = record['chunkCount'];
  const totalBytes = record['totalBytes'];
  const acquiredAtEpochSec = record['acquiredAtEpochSec'];
  const expiresAtEpochSec = record['expiresAtEpochSec'];

  if (
    !isNonEmptyString(schemaVersion) ||
    !isNonEmptyString(documentId) ||
    !isNonEmptyString(uploadId) ||
    !isNonEmptyString(ownerId) ||
    !isNonNegativeInt(fencingToken) ||
    !isNonNegativeInt(expectedVersion) ||
    !isNonEmptyString(stateHash) ||
    !isNonEmptyString(idempotencyKey) ||
    !isNonNegativeInt(chunkCount) ||
    !isNonNegativeInt(totalBytes) ||
    !isNonNegativeInt(acquiredAtEpochSec) ||
    !isNonNegativeInt(expiresAtEpochSec)
  ) {
    return null;
  }

  return {
    schemaVersion,
    documentId,
    uploadId,
    ownerId,
    fencingToken,
    expectedVersion,
    stateHash,
    idempotencyKey,
    chunkCount,
    totalBytes,
    acquiredAtEpochSec,
    expiresAtEpochSec,
  };
}

/**
 * Parsed chunk metadata and base64 payload read from the KV store.
 */
export interface ParsedMultipartChunk {
  readonly uploadId: string;
  readonly fencingToken: number;
  readonly partIndex: number;
  readonly chunkHash: string;
  readonly payloadBase64: string;
  readonly byteLength: number;
}

export function parseMultipartChunk(record: KeyValueRecord | null): ParsedMultipartChunk | null {
  if (!record) return null;

  const uploadId = record['uploadId'];
  const fencingToken = record['fencingToken'];
  const partIndex = record['partIndex'];
  const chunkHash = record['chunkHash'];
  const payloadBase64 = record['payloadBase64'];
  const byteLength = record['byteLength'];

  if (
    !isNonEmptyString(uploadId) ||
    !isNonNegativeInt(fencingToken) ||
    !isNonNegativeInt(partIndex) ||
    !isNonEmptyString(chunkHash) ||
    typeof payloadBase64 !== 'string' ||
    !isNonNegativeInt(byteLength)
  ) {
    return null;
  }

  return {
    uploadId,
    fencingToken,
    partIndex,
    chunkHash,
    payloadBase64,
    byteLength,
  };
}
