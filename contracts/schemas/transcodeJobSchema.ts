import type { JsonSchemaDefinition } from '../types/index.ts';
import {
  ID_STRING_PROPERTY,
  INGEST_SCHEMA_ID_BASE,
  ISO_TIMESTAMP_PROPERTY,
  JSON_SCHEMA_DRAFT_2020_12,
  NON_EMPTY_STRING_PROPERTY,
  SCHEMA_VERSION_PROPERTY,
  URI_STRING_PROPERTY,
} from './common.ts';

/** Draft 2020-12 JSON Schema for TranscodeJob. */
export const TRANSCODE_JOB_SCHEMA: JsonSchemaDefinition = {
  $schema: JSON_SCHEMA_DRAFT_2020_12,
  $id: `${INGEST_SCHEMA_ID_BASE}/TranscodeJob.schema.json`,
  title: 'TranscodeJob',
  description: 'Versioned transcode job contract dispatched to encoding workers.',
  type: 'object',
  additionalProperties: false,
  required: [
    'schemaVersion',
    'jobId',
    'assetId',
    'probeId',
    'status',
    'outputPrefixUri',
    'renditions',
    'priority',
    'createdAt',
  ],
  properties: {
    schemaVersion: SCHEMA_VERSION_PROPERTY,
    jobId: ID_STRING_PROPERTY,
    assetId: ID_STRING_PROPERTY,
    probeId: ID_STRING_PROPERTY,
    status: { type: 'string', enum: ['queued', 'running', 'completed', 'failed'] },
    outputPrefixUri: URI_STRING_PROPERTY,
    renditions: {
      type: 'array',
      minItems: 1,
      maxItems: 32,
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'renditionId',
          'videoCodec',
          'audioCodec',
          'width',
          'height',
          'videoBitrateKbps',
          'audioBitrateKbps',
        ],
        properties: {
          renditionId: ID_STRING_PROPERTY,
          videoCodec: NON_EMPTY_STRING_PROPERTY,
          audioCodec: NON_EMPTY_STRING_PROPERTY,
          width: { type: 'integer', minimum: 1 },
          height: { type: 'integer', minimum: 1 },
          videoBitrateKbps: { type: 'integer', minimum: 1 },
          audioBitrateKbps: { type: 'integer', minimum: 1 },
        },
      },
    },
    priority: { type: 'integer', minimum: 1, maximum: 100 },
    createdAt: ISO_TIMESTAMP_PROPERTY,
    updatedAt: ISO_TIMESTAMP_PROPERTY,
  },
};
