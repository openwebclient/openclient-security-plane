import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INGEST_INTAKE_ERROR_CODES, INGEST_MALWARE_SCAN_STATUSES } from '#contracts/index';
import { IngestIntakeError } from '../IngestIntakeError.ts';
import {
  buildContentAddressedObjectKey,
  computeDeterministicAssetId,
  computeSubmitRequestDigest,
  validateMagicBytesForContentType,
  verifyContentAddressedObjectKey,
} from '../keyAndDigest.ts';
import {
  validateIngestFinalizeInput,
  validateIngestSubmitInput,
} from '../validation.ts';

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

describe('ingestIntake validation', () => {
  it('builds and verifies content-addressed S3 keys and rejects traversal', () => {
    const key = buildContentAddressedObjectKey(SHA_A.toUpperCase(), 'movie-1080p.mp4');
    assert.equal(key, `assets/${SHA_A}/movie-1080p.mp4`);
    assert.equal(verifyContentAddressedObjectKey(key, SHA_A), true);
    assert.equal(verifyContentAddressedObjectKey(`assets/${SHA_B}/movie-1080p.mp4`, SHA_A), false);

    assert.throws(
      () => buildContentAddressedObjectKey('short', 'movie.mp4'),
      (err: unknown) => err instanceof IngestIntakeError && err.code === INGEST_INTAKE_ERROR_CODES.INVALID_CHECKSUM,
    );
    assert.throws(
      () => buildContentAddressedObjectKey(SHA_A, '../secret.mp4'),
      (err: unknown) => err instanceof IngestIntakeError && err.code === INGEST_INTAKE_ERROR_CODES.INVALID_INPUT,
    );
  });

  it('validates submit payload against contentType and fileSizeBytes constraints', () => {
    const normalized = validateIngestSubmitInput({
      tenantId: 'tenant-1',
      idempotencyKey: 'idem-001',
      filename: 'trailer.mp4',
      contentType: ' VIDEO/MP4 ',
      fileSizeBytes: 2048,
      checksumSha256: SHA_A.toUpperCase(),
    });
    assert.equal(normalized.contentType, 'video/mp4');
    assert.equal(normalized.checksumSha256, SHA_A);

    assert.throws(
      () =>
        validateIngestSubmitInput({
          tenantId: 'tenant-1',
          idempotencyKey: 'idem-001',
          filename: 'malware.exe',
          contentType: 'application/x-msdownload',
          fileSizeBytes: 100,
          checksumSha256: SHA_A,
        }),
      (err: unknown) => err instanceof IngestIntakeError && err.code === INGEST_INTAKE_ERROR_CODES.UNSUPPORTED_CONTENT_TYPE,
    );

    assert.throws(
      () =>
        validateIngestSubmitInput({
          tenantId: 'tenant-1',
          idempotencyKey: 'idem-001',
          filename: 'huge.mp4',
          contentType: 'video/mp4',
          fileSizeBytes: 10_000_000_000,
          checksumSha256: SHA_A,
        }),
      (err: unknown) => err instanceof IngestIntakeError && err.code === INGEST_INTAKE_ERROR_CODES.FILE_TOO_LARGE,
    );
  });

  it('validates magic bytes, deterministic IDs, request digests, and finalize inputs', () => {
    assert.equal(validateMagicBytesForContentType('image/png', '89504e470d0a1a0a'), true);
    assert.equal(validateMagicBytesForContentType('image/png', 'ffd8ffe0'), false);
    assert.equal(validateMagicBytesForContentType('text/vtt', 'deadbeef'), true);
    assert.equal(validateMagicBytesForContentType('video/mp4', undefined), true);

    const id1 = computeDeterministicAssetId('tenant-1', SHA_A);
    const id2 = computeDeterministicAssetId('tenant-1', SHA_A.toUpperCase());
    assert.equal(id1, id2);
    assert.match(id1, /^asset-[a-f0-9]{24}$/);

    const digest1 = computeSubmitRequestDigest({
      tenantId: 'tenant-1',
      idempotencyKey: 'k1',
      filename: 'a.mp4',
      contentType: 'video/mp4',
      fileSizeBytes: 100,
      checksumSha256: SHA_A,
    });
    const digest2 = computeSubmitRequestDigest({
      tenantId: 'tenant-1',
      idempotencyKey: 'k2',
      filename: 'a.mp4',
      contentType: 'video/mp4',
      fileSizeBytes: 100,
      checksumSha256: SHA_A,
    });
    assert.equal(digest1, digest2);

    const finalized = validateIngestFinalizeInput({
      tenantId: 'tenant-1',
      assetId: id1,
      observedSizeBytes: 100,
      observedChecksumSha256: SHA_A.toUpperCase(),
      malwareScanStatus: INGEST_MALWARE_SCAN_STATUSES.CLEAN,
    });
    assert.equal(finalized.observedChecksumSha256, SHA_A);
  });
});
