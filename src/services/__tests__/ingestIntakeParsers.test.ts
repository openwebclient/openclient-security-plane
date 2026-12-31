import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  INGEST_INTAKE_SCHEMA_VERSION,
  INGEST_INTAKE_STATUSES,
  INGEST_MALWARE_SCAN_STATUSES,
} from '#contracts/index';
import {
  parseIngestIdempotencyRecord,
  parseIngestManifestRecord,
  toManifestDynamoRecord,
} from '../ingestIntakeParsers.ts';

const SHA_A = 'a'.repeat(64);

describe('ingestIntakeParsers', () => {
  it('parses valid idempotency records and rejects malformed items', () => {
    assert.equal(parseIngestIdempotencyRecord(null), null);
    assert.equal(parseIngestIdempotencyRecord({ pk: 'x', sk: 'y', tenantId: 123 }), null);

    const parsed = parseIngestIdempotencyRecord({
      pk: 'INGEST_IDEM#t1#k1',
      sk: 'IDEMPOTENCY',
      tenantId: 't1',
      idempotencyKey: 'k1',
      assetId: 'asset-1',
      requestDigest: SHA_A,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    assert.deepEqual(parsed, {
      tenantId: 't1',
      idempotencyKey: 'k1',
      assetId: 'asset-1',
      requestDigest: SHA_A,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('round-trips manifest records to and from DynamoDB items', () => {
    const manifest = {
      schemaVersion: INGEST_INTAKE_SCHEMA_VERSION,
      assetId: 'asset-1',
      tenantId: 't1',
      idempotencyKey: 'k1',
      objectKey: `assets/${SHA_A}/movie.mp4`,
      filename: 'movie.mp4',
      contentType: 'video/mp4',
      fileSizeBytes: 1024,
      checksumSha256: SHA_A,
      status: INGEST_INTAKE_STATUSES.PENDING_UPLOAD,
      malwareScanStatus: INGEST_MALWARE_SCAN_STATUSES.PENDING,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const dynamo = toManifestDynamoRecord(manifest);
    assert.equal(dynamo.pk, 'INGEST_ASSET#t1#asset-1');
    assert.equal(dynamo.sk, 'MANIFEST');

    const roundTripped = parseIngestManifestRecord(dynamo);
    assert.deepEqual(roundTripped, manifest);
    assert.equal(parseIngestManifestRecord(null), null);
    assert.equal(parseIngestManifestRecord({ pk: 'x', sk: 'y', assetId: 'bad' }), null);
  });
});
