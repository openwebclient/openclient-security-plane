import {
  JSON_SCHEMA_TYPES,
  PACKAGING_FORMAT_LIST,
  isJsonSchemaType,
  type JsonSchemaProperty,
  type JsonSchemaType,
} from '../types/index.ts';

export { JSON_SCHEMA_TYPES, isJsonSchemaType, type JsonSchemaType };

export const JSON_SCHEMA_DRAFT_2020_12 = 'https://json-schema.org/draft/2020-12/schema';
export const INGEST_SCHEMA_ID_BASE = 'https://openclient.dev/schemas/ingest/v1';

/** JSON Schema property for semantic contract version strings. */
export const SCHEMA_VERSION_PROPERTY: JsonSchemaProperty = {
  type: JSON_SCHEMA_TYPES.STRING,
  pattern: '^\\d+\\.\\d+\\.\\d+$',
  description: 'Semantic version of the contract schema (MAJOR.MINOR.PATCH).',
};

/** JSON Schema property for URL-safe identifier strings. */
export const ID_STRING_PROPERTY: JsonSchemaProperty = {
  type: JSON_SCHEMA_TYPES.STRING,
  minLength: 1,
  maxLength: 128,
  pattern: '^[A-Za-z0-9._:-]+$',
};

/** JSON Schema property for bounded non-empty strings. */
export const NON_EMPTY_STRING_PROPERTY: JsonSchemaProperty = {
  type: JSON_SCHEMA_TYPES.STRING,
  minLength: 1,
  maxLength: 512,
};

/** JSON Schema property for ISO-8601 date-time timestamps. */
export const ISO_TIMESTAMP_PROPERTY: JsonSchemaProperty = {
  type: JSON_SCHEMA_TYPES.STRING,
  format: 'date-time',
  minLength: 20,
  maxLength: 64,
};

/** JSON Schema property for bounded URI strings. */
export const URI_STRING_PROPERTY: JsonSchemaProperty = {
  type: JSON_SCHEMA_TYPES.STRING,
  format: 'uri',
  minLength: 1,
  maxLength: 2048,
};

/** JSON Schema property for lowercase 64-char SHA-256 hex digests. */
export const SHA256_HEX_PROPERTY: JsonSchemaProperty = {
  type: JSON_SCHEMA_TYPES.STRING,
  pattern: '^[a-f0-9]{64}$',
};

/** JSON Schema property for supported adaptive streaming packaging formats. */
export const PACKAGING_FORMAT_PROPERTY: JsonSchemaProperty = {
  type: JSON_SCHEMA_TYPES.STRING,
  enum: PACKAGING_FORMAT_LIST,
};
