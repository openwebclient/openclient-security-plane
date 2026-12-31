import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  INGEST_INTAKE_ERROR_CODES,
  INGEST_INTAKE_SCHEMA_VERSION,
  INGEST_INTAKE_STATUSES,
  INGEST_MALWARE_SCAN_STATUSES,
  isIngestIntakeErrorCode,
  isIngestIntakeStatus,
  isIngestIntakeSubmitInput,
  isIngestMalwareScanStatus,
  isIngestManifestRecord,
  isIngestUploadFinalizeInput,
} from '../index.ts';

const SHA256_A = 'a'.repeat(64);

describe('ingestIntake contracts & guards', () => {
  it('freezes canonical enum objects and exposes schema version', () => {
    assert.equal(INGEST_INTAKE_SCHEMA_VERSION, '1.0.0');
    assert.equal(Object.isFrozen(INGEST_INTAKE_ERROR_CODES), true);
    assert.equal(Object.isFrozen(INGEST_INTAKE_STATUSES), true);
    assert.equal(Object.isFrozen(INGEST_MALWARE_SCAN_STATUSES), true);
  });

  it('validates error codes, lifecycle statuses, and malware scan statuses', () => {
    for (const code of Object.values(INGEST_INTAKE_ERROR_CODES)) {
      assert.equal(isIngestIntakeErrorCode(code), true);
    }
    assert.equal(isIngestIntakeErrorCode('UNKNOWN_CODE'), false);
    assert.equal(isIngestIntakeErrorCode(123), false);

    for (const status of Object.values(INGEST_INTAKE_STATUSES)) {
      assert.equal(isIngestIntakeStatus(status), true);
    }
    assert.equal(isIngestIntakeStatus('invalid_status'), false);

    for (const scan of Object.values(INGEST_MALWARE_SCAN_STATUSES)) {
      assert.equal(isIngestMalwareScanStatus(scan), true);
    }
    assert.equal(isIngestMalwareScanStatus('bypassed'), false);
  });

  it('validates IngestIntakeSubmitInput, IngestUploadFinalizeInput, and IngestManifestRecord guards', () => {
    const validSubmit = {
      tenantId: 'tenant-1',
      idempotencyKey: 'idem-1',
      filename: 'movie.mp4',
      contentType: 'video/mp4',
      fileSizeBytes: 1024,
      checksumSha256: SHA256_A,
      tags: ['hdr'],
    };
    assert.equal(isIngestIntakeSubmitInput(validSubmit), true);
    assert.equal(isIngestIntakeSubmitInput({ ...validSubmit, fileSizeBytes: -1 }), false);
    assert.equal(isIngestIntakeSubmitInput({ ...validSubmit, tags: [''] }), false);
    assert.equal(isIngestIntakeSubmitInput(null), false);

    const validFinalize = {
      tenantId: 'tenant-1',
      assetId: 'asset-1',
      observedSizeBytes: 1024,
      observedChecksumSha256: SHA256_A,
      malwareScanStatus: INGEST_MALWARE_SCAN_STATUSES.CLEAN,
      magicBytesHex: '0000001866747970',
    };
    assert.equal(isIngestUploadFinalizeInput(validFinalize), true);
    assert.equal(isIngestUploadFinalizeInput({ ...validFinalize, malwareScanStatus: 'bad' }), false);

    const validManifest = {
      schemaVersion: INGEST_INTAKE_SCHEMA_VERSION,
      assetId: 'asset-1',
      tenantId: 'tenant-1',
      idempotencyKey: 'idem-1',
      objectKey: `assets/${SHA256_A}/movie.mp4`,
      filename: 'movie.mp4',
      contentType: 'video/mp4',
      fileSizeBytes: 1024,
      checksumSha256: SHA256_A,
      status: INGEST_INTAKE_STATUSES.PENDING_UPLOAD,
      malwareScanStatus: INGEST_MALWARE_SCAN_STATUSES.PENDING,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    assert.equal(isIngestManifestRecord(validManifest), true);
    assert.equal(isIngestManifestRecord({ ...validManifest, fileSizeBytes: 0 }), false);
  });
});
