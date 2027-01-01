import type { JsonSchemaDefinition } from '../types/index.ts';
import {
  ID_STRING_PROPERTY,
  INGEST_SCHEMA_ID_BASE,
  ISO_TIMESTAMP_PROPERTY,
  JSON_SCHEMA_DRAFT_2020_12,
  JSON_SCHEMA_TYPES,
  NON_EMPTY_STRING_PROPERTY,
  PACKAGING_FORMAT_PROPERTY,
  SCHEMA_VERSION_PROPERTY,
  URI_STRING_PROPERTY,
} from './common.ts';

/** Draft 2020-12 JSON Schema for PublishedManifest. */
export const PUBLISHED_MANIFEST_SCHEMA: JsonSchemaDefinition = {
  $schema: JSON_SCHEMA_DRAFT_2020_12,
  $id: `${INGEST_SCHEMA_ID_BASE}/PublishedManifest.schema.json`,
  title: 'PublishedManifest',
  description: 'Versioned published manifest emitted at the end of the ingestion pipeline.',
  type: JSON_SCHEMA_TYPES.OBJECT,
  additionalProperties: false,
  required: [
    'schemaVersion',
    'manifestId',
    'assetId',
    'jobId',
    'profileId',
    'format',
    'masterManifestUri',
    'variants',
    'publishedAt',
  ],
  properties: {
    schemaVersion: SCHEMA_VERSION_PROPERTY,
    manifestId: ID_STRING_PROPERTY,
    assetId: ID_STRING_PROPERTY,
    jobId: ID_STRING_PROPERTY,
    profileId: ID_STRING_PROPERTY,
    format: PACKAGING_FORMAT_PROPERTY,
    masterManifestUri: URI_STRING_PROPERTY,
    variants: {
      type: JSON_SCHEMA_TYPES.ARRAY,
      minItems: 1,
      maxItems: 64,
      items: {
        type: JSON_SCHEMA_TYPES.OBJECT,
        additionalProperties: false,
        required: ['variantId', 'uri', 'bandwidthBps', 'codecs'],
        properties: {
          variantId: ID_STRING_PROPERTY,
          uri: URI_STRING_PROPERTY,
          bandwidthBps: { type: JSON_SCHEMA_TYPES.INTEGER, minimum: 1 },
          codecs: NON_EMPTY_STRING_PROPERTY,
          resolution: { type: JSON_SCHEMA_TYPES.STRING, pattern: '^\\d+x\\d+$' },
        },
      },
    },
    publishedAt: ISO_TIMESTAMP_PROPERTY,
    ttlSeconds: { type: JSON_SCHEMA_TYPES.INTEGER, minimum: 0 },
  },
};
