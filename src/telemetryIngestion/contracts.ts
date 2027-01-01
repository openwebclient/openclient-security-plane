/** Schema version for telemetry ingestion contracts and artifacts. */
export const TELEMETRY_INGESTION_SCHEMA_VERSION = '1.0.0' as const;

/** Canonical frozen error codes for telemetry ingestion. */
export const TELEMETRY_ERROR_CODES = Object.freeze({
  INVALID_INPUT: 'TELEMETRY_INVALID_INPUT',
  BATCH_TOO_LARGE: 'TELEMETRY_BATCH_TOO_LARGE',
  PAYLOAD_TOO_LARGE: 'TELEMETRY_PAYLOAD_TOO_LARGE',
  SCHEMA_NOT_FOUND: 'TELEMETRY_SCHEMA_NOT_FOUND',
  SCHEMA_VALIDATION_FAILED: 'TELEMETRY_SCHEMA_VALIDATION_FAILED',
  SCHEMA_INCOMPATIBLE: 'TELEMETRY_SCHEMA_INCOMPATIBLE',
  PERSISTENCE_FAILED: 'TELEMETRY_PERSISTENCE_FAILED',
} as const);

/** Union of canonical telemetry ingestion error codes. */
export type TelemetryErrorCode =
  (typeof TELEMETRY_ERROR_CODES)[keyof typeof TELEMETRY_ERROR_CODES];

/** Supported telemetry routing channels. */
export const TELEMETRY_CHANNELS = Object.freeze({
  STANDARD: 'standard',
  QOE: 'qoe',
} as const);

/** Telemetry routing channel. */
export type TelemetryChannel =
  (typeof TELEMETRY_CHANNELS)[keyof typeof TELEMETRY_CHANNELS];

/** Supported PII scrubbing modes. */
export const PII_SCRUB_MODES = Object.freeze({
  REDACT: 'redact',
  HASH: 'hash',
} as const);

/** PII scrubbing mode. */
export type PiiScrubMode = (typeof PII_SCRUB_MODES)[keyof typeof PII_SCRUB_MODES];

/** Supported schema registry compatibility policies. */
export const SCHEMA_COMPATIBILITY_MODES = Object.freeze({
  BACKWARD: 'backward',
  STRICT: 'strict',
} as const);

/** Schema registry compatibility mode. */
export type SchemaCompatibilityMode =
  (typeof SCHEMA_COMPATIBILITY_MODES)[keyof typeof SCHEMA_COMPATIBILITY_MODES];

/** Supported primitive/structured field types in telemetry schemas. */
export type TelemetryFieldType = 'string' | 'number' | 'boolean' | 'object' | 'array';
/** Schema definition registered for an `(eventType, version)` pair. */
export interface TelemetrySchemaDefinition {
  readonly eventType: string;
  readonly version: string;
  readonly channel: TelemetryChannel;
  readonly requiredFields: readonly string[];
  readonly fieldTypes: Readonly<Record<string, TelemetryFieldType>>;
  readonly allowAdditionalProperties?: boolean;
}
/** Configuration for deterministic PII scrubbing. */
export interface PiiScrubConfig {
  readonly mode?: PiiScrubMode;
  readonly sensitiveKeys?: readonly string[];
  readonly hashSalt?: string;
}
/** Configuration for sampled QoE channel routing. */
export interface QoeSamplingConfig {
  readonly sampleRate?: number;
  readonly alwaysSampleErrors?: boolean;
}
/** Single telemetry event input payload. */
export interface TelemetryEventInput {
  readonly eventId: string;
  readonly eventType: string;
  readonly schemaVersion: string;
  readonly occurredAt: string;
  readonly sessionId?: string;
  readonly channel?: TelemetryChannel;
  readonly payload: Readonly<Record<string, unknown>>;
}
/** Batched telemetry ingestion request payload. */
export interface TelemetryBatchInput {
  readonly tenantId: string;
  readonly batchId: string;
  readonly correlationId?: string;
  readonly piiScrub?: PiiScrubConfig;
  readonly qoeSampling?: QoeSamplingConfig;
  readonly events: readonly TelemetryEventInput[];
}
/** Scrubbed telemetry event ready for queuing and warehousing. */
export interface ScrubbedTelemetryEvent {
  readonly eventId: string;
  readonly eventType: string;
  readonly eventSchemaVersion: string;
  readonly channel: TelemetryChannel;
  readonly occurredAt: string;
  readonly sessionId?: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly scrubbedFields: readonly string[];
}

/** Queue record emitted after validation, scrubbing, and sampling. */
export interface TelemetryQueueRecord {
  readonly schemaVersion: string;
  readonly tenantId: string;
  readonly batchId: string;
  readonly event: ScrubbedTelemetryEvent;
  readonly enqueuedAt: string;
  readonly sampleRate: number;
}

/** Warehouse record persisted after queue processing. */
export interface TelemetryWarehouseRecord {
  readonly schemaVersion: string;
  readonly tenantId: string;
  readonly batchId: string;
  readonly channel: TelemetryChannel;
  readonly eventId: string;
  readonly eventType: string;
  readonly eventSchemaVersion: string;
  readonly occurredAt: string;
  readonly ingestedAt: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly scrubbedFields: readonly string[];
}

/** Deterministic audit summary emitted per ingested batch. */
export interface TelemetryAuditRecord {
  readonly schemaVersion: string;
  readonly tenantId: string;
  readonly batchId: string;
  readonly acceptedCount: number;
  readonly duplicateCount: number;
  readonly droppedSampledCount: number;
  readonly scrubbedEventCount: number;
  readonly recordedAt: string;
}

/** Complete deterministic result returned by `TelemetryIngestionService.ingestBatch`. */
export interface TelemetryBatchResult {
  readonly schemaVersion: string;
  readonly tenantId: string;
  readonly batchId: string;
  readonly acceptedCount: number;
  readonly duplicateCount: number;
  readonly droppedSampledCount: number;
  readonly queuedRecords: readonly TelemetryQueueRecord[];
  readonly warehouseRecords: readonly TelemetryWarehouseRecord[];
  readonly auditRecord: TelemetryAuditRecord;
}
