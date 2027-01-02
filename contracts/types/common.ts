export const INGEST_SCHEMA_VERSION = '1.0.0' as const;

export const INGEST_CONTRACT_NAMES = [
  'MediaAsset',
  'ProbeResult',
  'TranscodeJob',
  'PackagingProfile',
  'PublishedManifest',
  'IngestError',
] as const;

export type IngestContractName = (typeof INGEST_CONTRACT_NAMES)[number];

/** Canonical contract validation error codes. */
export const CONTRACT_VALIDATION_ERROR_CODES = Object.freeze({
  INVALID_CONTRACT_INPUT: 'INVALID_CONTRACT_INPUT',
  MISSING_SCHEMA_VERSION: 'MISSING_SCHEMA_VERSION',
  UNSUPPORTED_SCHEMA_VERSION: 'UNSUPPORTED_SCHEMA_VERSION',
  UNKNOWN_CONTRACT: 'UNKNOWN_CONTRACT',
  SCHEMA_VALIDATION_FAILED: 'SCHEMA_VALIDATION_FAILED',
  MALFORMED_JSON: 'MALFORMED_JSON',
} as const);

/** Closed union of contract validation error codes derived from `CONTRACT_VALIDATION_ERROR_CODES`. */
export type ContractValidationErrorCode =
  (typeof CONTRACT_VALIDATION_ERROR_CODES)[keyof typeof CONTRACT_VALIDATION_ERROR_CODES];

const CONTRACT_VALIDATION_ERROR_CODE_SET: ReadonlySet<unknown> = new Set(
  Object.values(CONTRACT_VALIDATION_ERROR_CODES),
);

/** Runtime type guard for `ContractValidationErrorCode`. */
export const isContractValidationErrorCode = (value: unknown): value is ContractValidationErrorCode =>
  typeof value === 'string' && CONTRACT_VALIDATION_ERROR_CODE_SET.has(value);

/** Canonical metadata descriptor coupling a contract error code to its HTTP status and default message. */
export interface ContractErrorDescriptor {
  readonly httpStatus: number;
  readonly defaultMessage: string;
}

/** Single field-level schema validation failure detail. */
export interface ValidationIssue {
  readonly path: string;
  readonly message: string;
  readonly keyword: string;
}

/** Frozen JSON Schema Draft 2020-12 primitive type discriminants. */
export const JSON_SCHEMA_TYPES = Object.freeze({
  OBJECT: 'object',
  ARRAY: 'array',
  STRING: 'string',
  NUMBER: 'number',
  INTEGER: 'integer',
  BOOLEAN: 'boolean',
  NULL: 'null',
} as const);

/** Closed JSON Schema Draft 2020-12 primitive type union derived from `JSON_SCHEMA_TYPES`. */
export type JsonSchemaType = (typeof JSON_SCHEMA_TYPES)[keyof typeof JSON_SCHEMA_TYPES];

const JSON_SCHEMA_TYPE_SET: ReadonlySet<unknown> = new Set(Object.values(JSON_SCHEMA_TYPES));

/** Runtime type guard for `JsonSchemaType`. */
export const isJsonSchemaType = (value: unknown): value is JsonSchemaType =>
  typeof value === 'string' && JSON_SCHEMA_TYPE_SET.has(value);

/** Draft 2020-12 JSON Schema property descriptor. */
export interface JsonSchemaProperty {
  readonly type: JsonSchemaType;
  readonly description?: string;
  readonly const?: string | number | boolean;
  readonly enum?: readonly (string | number | boolean)[];
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly pattern?: string;
  readonly format?: 'date-time' | 'uri';
  readonly minimum?: number;
  readonly maximum?: number;
  readonly exclusiveMinimum?: number;
  readonly minItems?: number;
  readonly maxItems?: number;
  readonly items?: JsonSchemaProperty;
  readonly properties?: Readonly<Record<string, JsonSchemaProperty>>;
  readonly required?: readonly string[];
  readonly additionalProperties?: boolean;
}

/** Closed Draft 2020-12 JSON Schema definition for an ingestion contract. */
export interface JsonSchemaDefinition {
  readonly $schema: string;
  readonly $id: string;
  readonly title: IngestContractName;
  readonly description: string;
  readonly type: 'object';
  readonly additionalProperties: false;
  readonly required: readonly string[];
  readonly properties: Readonly<Record<string, JsonSchemaProperty>>;
}
