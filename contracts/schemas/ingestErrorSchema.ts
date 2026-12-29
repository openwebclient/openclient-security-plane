import type { JsonSchemaDefinition } from '../types/index.ts';
import {
  ID_STRING_PROPERTY,
  INGEST_SCHEMA_ID_BASE,
  ISO_TIMESTAMP_PROPERTY,
  JSON_SCHEMA_DRAFT_2020_12,
  NON_EMPTY_STRING_PROPERTY,
  SCHEMA_VERSION_PROPERTY,
} from './common.ts';

/** Draft 2020-12 JSON Schema for IngestError. */
export const INGEST_ERROR_SCHEMA: JsonSchemaDefinition = {
  $schema: JSON_SCHEMA_DRAFT_2020_12,
  $id: `${INGEST_SCHEMA_ID_BASE}/IngestError.schema.json`,
  title: 'IngestError',
  description: 'Versioned structured error envelope emitted on ingestion pipeline failures.',
  type: 'object',
  additionalProperties: false,
  required: [
    'schemaVersion',
    'errorId',
    'stage',
    'code',
    'message',
    'retryable',
    'occurredAt',
  ],
  properties: {
    schemaVersion: SCHEMA_VERSION_PROPERTY,
    errorId: ID_STRING_PROPERTY,
    stage: {
      type: 'string',
      enum: ['upload', 'probe', 'transcode', 'package', 'publish', 'validation'],
    },
    code: { type: 'string', minLength: 1, maxLength: 128, pattern: '^[A-Z0-9_]+$' },
    message: { type: 'string', minLength: 1, maxLength: 2048 },
    retryable: { type: 'boolean' },
    occurredAt: ISO_TIMESTAMP_PROPERTY,
    assetId: ID_STRING_PROPERTY,
    jobId: ID_STRING_PROPERTY,
    correlationId: NON_EMPTY_STRING_PROPERTY,
  },
};
