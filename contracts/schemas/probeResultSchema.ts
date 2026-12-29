import type { JsonSchemaDefinition } from '../types/index.ts';
import {
  ID_STRING_PROPERTY,
  INGEST_SCHEMA_ID_BASE,
  ISO_TIMESTAMP_PROPERTY,
  JSON_SCHEMA_DRAFT_2020_12,
  NON_EMPTY_STRING_PROPERTY,
  SCHEMA_VERSION_PROPERTY,
} from './common.ts';

/** Draft 2020-12 JSON Schema for ProbeResult. */
export const PROBE_RESULT_SCHEMA: JsonSchemaDefinition = {
  $schema: JSON_SCHEMA_DRAFT_2020_12,
  $id: `${INGEST_SCHEMA_ID_BASE}/ProbeResult.schema.json`,
  title: 'ProbeResult',
  description: 'Versioned media probe result produced after inspecting a MediaAsset.',
  type: 'object',
  additionalProperties: false,
  required: [
    'schemaVersion',
    'assetId',
    'probeId',
    'containerFormat',
    'durationMs',
    'fileSizeBytes',
    'streams',
    'probedAt',
  ],
  properties: {
    schemaVersion: SCHEMA_VERSION_PROPERTY,
    assetId: ID_STRING_PROPERTY,
    probeId: ID_STRING_PROPERTY,
    containerFormat: NON_EMPTY_STRING_PROPERTY,
    durationMs: { type: 'integer', minimum: 1 },
    fileSizeBytes: { type: 'integer', minimum: 1 },
    streams: {
      type: 'array',
      minItems: 1,
      maxItems: 128,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['index', 'kind', 'codec'],
        properties: {
          index: { type: 'integer', minimum: 0 },
          kind: { type: 'string', enum: ['video', 'audio', 'subtitle', 'data'] },
          codec: NON_EMPTY_STRING_PROPERTY,
          bitrateBps: { type: 'integer', minimum: 1 },
          width: { type: 'integer', minimum: 1 },
          height: { type: 'integer', minimum: 1 },
          frameRate: { type: 'number', exclusiveMinimum: 0 },
          channels: { type: 'integer', minimum: 1 },
          language: { type: 'string', minLength: 2, maxLength: 16 },
        },
      },
    },
    probedAt: ISO_TIMESTAMP_PROPERTY,
  },
};
