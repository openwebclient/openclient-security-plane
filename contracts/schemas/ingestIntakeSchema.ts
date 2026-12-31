import {
  INGEST_INTAKE_STATUSES,
  INGEST_MALWARE_SCAN_STATUSES,
} from '../types/ingestIntake.ts';
import {
  ID_STRING_PROPERTY,
  INGEST_SCHEMA_ID_BASE,
  ISO_TIMESTAMP_PROPERTY,
  JSON_SCHEMA_DRAFT_2020_12,
  NON_EMPTY_STRING_PROPERTY,
  SCHEMA_VERSION_PROPERTY,
  SHA256_HEX_PROPERTY,
} from './common.ts';

/** Draft 2020-12 JSON Schema for `IngestManifestRecord`. */
export const INGEST_INTAKE_MANIFEST_SCHEMA = Object.freeze({
  $schema: JSON_SCHEMA_DRAFT_2020_12,
  $id: `${INGEST_SCHEMA_ID_BASE}/IngestManifestRecord.schema.json`,
  title: 'IngestManifestRecord',
  description: 'Versioned ingestion intake manifest record with content-addressed S3 key and scan state.',
  type: 'object',
  additionalProperties: false,
  required: [
    'schemaVersion',
    'assetId',
    'tenantId',
    'idempotencyKey',
    'objectKey',
    'filename',
    'contentType',
    'fileSizeBytes',
    'checksumSha256',
    'status',
    'malwareScanStatus',
    'createdAt',
    'updatedAt',
  ],
  properties: {
    schemaVersion: SCHEMA_VERSION_PROPERTY,
    assetId: ID_STRING_PROPERTY,
    tenantId: ID_STRING_PROPERTY,
    idempotencyKey: NON_EMPTY_STRING_PROPERTY,
    objectKey: { type: 'string', minLength: 74, maxLength: 512, pattern: '^assets/[a-f0-9]{64}/[^/]+$' },
    filename: NON_EMPTY_STRING_PROPERTY,
    contentType: { type: 'string', minLength: 3, maxLength: 128, pattern: '^[a-zA-Z0-9.+_-]+/[a-zA-Z0-9.+_-]+$' },
    fileSizeBytes: { type: 'integer', minimum: 1 },
    checksumSha256: SHA256_HEX_PROPERTY,
    status: { type: 'string', enum: Object.values(INGEST_INTAKE_STATUSES) },
    malwareScanStatus: { type: 'string', enum: Object.values(INGEST_MALWARE_SCAN_STATUSES) },
    createdAt: ISO_TIMESTAMP_PROPERTY,
    updatedAt: ISO_TIMESTAMP_PROPERTY,
    title: NON_EMPTY_STRING_PROPERTY,
    tags: {
      type: 'array',
      maxItems: 64,
      items: { type: 'string', minLength: 1, maxLength: 64 },
    },
  },
});
