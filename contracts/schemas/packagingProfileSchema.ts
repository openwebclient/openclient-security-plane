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
} from './common.ts';

/** Draft 2020-12 JSON Schema for PackagingProfile. */
export const PACKAGING_PROFILE_SCHEMA: JsonSchemaDefinition = {
  $schema: JSON_SCHEMA_DRAFT_2020_12,
  $id: `${INGEST_SCHEMA_ID_BASE}/PackagingProfile.schema.json`,
  title: 'PackagingProfile',
  description: 'Versioned packaging profile governing segmentation and DRM output.',
  type: JSON_SCHEMA_TYPES.OBJECT,
  additionalProperties: false,
  required: [
    'schemaVersion',
    'profileId',
    'name',
    'format',
    'segmentDurationSeconds',
    'encryptionRequired',
    'createdAt',
  ],
  properties: {
    schemaVersion: SCHEMA_VERSION_PROPERTY,
    profileId: ID_STRING_PROPERTY,
    name: NON_EMPTY_STRING_PROPERTY,
    format: PACKAGING_FORMAT_PROPERTY,
    segmentDurationSeconds: { type: JSON_SCHEMA_TYPES.INTEGER, minimum: 1, maximum: 60 },
    encryptionRequired: { type: JSON_SCHEMA_TYPES.BOOLEAN },
    drm: {
      type: JSON_SCHEMA_TYPES.OBJECT,
      additionalProperties: false,
      required: ['enabled', 'systems'],
      properties: {
        enabled: { type: JSON_SCHEMA_TYPES.BOOLEAN },
        systems: {
          type: JSON_SCHEMA_TYPES.ARRAY,
          minItems: 0,
          maxItems: 8,
          items: { type: JSON_SCHEMA_TYPES.STRING, enum: ['widevine', 'fairplay', 'playready', 'clearkey'] },
        },
        keyRotationIntervalSeconds: { type: JSON_SCHEMA_TYPES.INTEGER, minimum: 60 },
      },
    },
    createdAt: ISO_TIMESTAMP_PROPERTY,
  },
};
