import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  INGEST_INTAKE_MANIFEST_SCHEMA,
  INGEST_INTAKE_SCHEMA_VERSION,
  INGEST_INTAKE_STATUSES,
  INGEST_MALWARE_SCAN_STATUSES,
  isIngestManifestRecord,
} from '#contracts/index';

const SHA256_A = 'a'.repeat(64);

describe('INGEST_INTAKE_MANIFEST_SCHEMA', () => {
  it('validates canonical manifest records and rejects non-content-addressed keys', () => {
    const valid = {
      schemaVersion: INGEST_INTAKE_SCHEMA_VERSION,
      assetId: 'asset-1234',
      tenantId: 'tenant-1',
      idempotencyKey: 'idem-001',
      objectKey: `assets/${SHA256_A}/feature.mp4`,
      filename: 'feature.mp4',
      contentType: 'video/mp4',
      fileSizeBytes: 4096,
      checksumSha256: SHA256_A,
      status: INGEST_INTAKE_STATUSES.READY,
      malwareScanStatus: INGEST_MALWARE_SCAN_STATUSES.CLEAN,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:01:00.000Z',
    };

    assert.equal(INGEST_INTAKE_MANIFEST_SCHEMA.title, 'IngestManifestRecord');
    assert.equal(isIngestManifestRecord(valid), true);
    assert.equal(
      INGEST_INTAKE_MANIFEST_SCHEMA.required.every((k) => k in valid),
      true,
    );
    assert.equal(
      new RegExp(INGEST_INTAKE_MANIFEST_SCHEMA.properties.objectKey.pattern).test(valid.objectKey),
      true,
    );
    assert.equal(
      new RegExp(INGEST_INTAKE_MANIFEST_SCHEMA.properties.objectKey.pattern).test('uploads/random/feature.mp4'),
      false,
    );
  });
});
