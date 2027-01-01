import type { JsonSchemaDefinition } from '../types/index.ts';
import {
  ID_STRING_PROPERTY,
  INGEST_SCHEMA_ID_BASE,
  ISO_TIMESTAMP_PROPERTY,
  JSON_SCHEMA_DRAFT_2020_12,
  JSON_SCHEMA_TYPES,
  NON_EMPTY_STRING_PROPERTY,
  SCHEMA_VERSION_PROPERTY,
  SHA256_HEX_PROPERTY,
  URI_STRING_PROPERTY,
} from './common.ts';

/** Draft 2020-12 JSON Schema for MediaAsset. */
export const MEDIA_ASSET_SCHEMA: JsonSchemaDefinition = {
  $schema: JSON_SCHEMA_DRAFT_2020_12,
  $id: `${INGEST_SCHEMA_ID_BASE}/MediaAsset.schema.json`,
  title: 'MediaAsset',
  description: 'Versioned source media asset contract entering the ingestion pipeline.',
  type: JSON_SCHEMA_TYPES.OBJECT,
  additionalProperties: false,
  required: [
    'schemaVersion',
    'assetId',
    'tenantId',
    'sourceUri',
    'contentType',
    'fileSizeBytes',
    'checksumSha256',
    'createdAt',
  ],
  properties: {
    schemaVersion: SCHEMA_VERSION_PROPERTY,
    assetId: ID_STRING_PROPERTY,
    tenantId: ID_STRING_PROPERTY,
    sourceUri: URI_STRING_PROPERTY,
    contentType: { type: JSON_SCHEMA_TYPES.STRING, minLength: 3, maxLength: 128, pattern: '^[a-z]+/[a-z0-9.+-]+$' },
    fileSizeBytes: { type: JSON_SCHEMA_TYPES.INTEGER, minimum: 1 },
    checksumSha256: SHA256_HEX_PROPERTY,
    createdAt: ISO_TIMESTAMP_PROPERTY,
    title: NON_EMPTY_STRING_PROPERTY,
    tags: {
      type: JSON_SCHEMA_TYPES.ARRAY,
      maxItems: 64,
      items: { type: JSON_SCHEMA_TYPES.STRING, minLength: 1, maxLength: 64 },
    },
  },
};
