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

export type ContractValidationErrorCode =
  | 'INVALID_CONTRACT_INPUT'
  | 'MISSING_SCHEMA_VERSION'
  | 'UNSUPPORTED_SCHEMA_VERSION'
  | 'UNKNOWN_CONTRACT'
  | 'SCHEMA_VALIDATION_FAILED'
  | 'MALFORMED_JSON';

/** Single field-level schema validation failure detail. */
export interface ValidationIssue {
  readonly path: string;
  readonly message: string;
  readonly keyword: string;
}

export type JsonSchemaType =
  | 'object'
  | 'array'
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'null';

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
