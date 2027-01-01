import {
  TELEMETRY_CHANNELS,
  type TelemetrySchemaDefinition,
} from './contracts.ts';

/** DynamoDB partition and sort-key prefixes for telemetry ingestion records. */
export const TELEMETRY_KEYS = Object.freeze({
  TENANT_PARTITION_PREFIX: 'TELEMETRY_TENANT#',
  EVENT_RECEIPT_PREFIX: 'EVENT_RECEIPT#',
  QUEUE_PREFIX: 'TELEMETRY_QUEUE#',
  WAREHOUSE_PREFIX: 'TELEMETRY_WAREHOUSE#',
  AUDIT_PREFIX: 'TELEMETRY_AUDIT#',
} as const);

/** Structured audit event identifiers for telemetry ingestion. */
export const TELEMETRY_AUDIT_EVENTS = Object.freeze({
  BATCH_INGESTED: 'SECURITY_TELEMETRY_BATCH_INGESTED',
  BATCH_REJECTED: 'SECURITY_TELEMETRY_BATCH_REJECTED',
} as const);

/** Bounded operational limits and defaults for telemetry ingestion. */
export const TELEMETRY_LIMITS = Object.freeze({
  maxBatchSize: 100,
  maxEventPayloadBytes: 32_768,
  defaultTtlSeconds: 2_592_000,
  defaultQoeSampleRate: 0.1,
  redactedPlaceholder: '[REDACTED]',
} as const);

/** Default case-insensitive field key fragments treated as PII or secrets. */
export const DEFAULT_PII_SENSITIVE_KEYS: readonly string[] = Object.freeze([
  'email',
  'ip',
  'ipaddress',
  'ipv4',
  'ipv6',
  'token',
  'accesstoken',
  'refreshtoken',
  'authorization',
  'password',
  'secret',
  'cookie',
  'ssn',
  'phone',
  'phonenumber',
]);

/** Built-in canonical telemetry event schemas registered at startup. */
export const DEFAULT_TELEMETRY_SCHEMAS: readonly TelemetrySchemaDefinition[] = Object.freeze([
  {
    eventType: 'playback.heartbeat',
    version: '1.0.0',
    channel: TELEMETRY_CHANNELS.STANDARD,
    requiredFields: ['mediaId', 'positionSeconds', 'state'],
    fieldTypes: {
      mediaId: 'string',
      positionSeconds: 'number',
      state: 'string',
      bitrateKbps: 'number',
    },
    allowAdditionalProperties: true,
  },
  {
    eventType: 'playback.error',
    version: '1.0.0',
    channel: TELEMETRY_CHANNELS.STANDARD,
    requiredFields: ['mediaId', 'errorCode', 'fatal'],
    fieldTypes: {
      mediaId: 'string',
      errorCode: 'string',
      fatal: 'boolean',
      message: 'string',
    },
    allowAdditionalProperties: true,
  },
  {
    eventType: 'qoe.abr_switch',
    version: '1.0.0',
    channel: TELEMETRY_CHANNELS.QOE,
    requiredFields: ['mediaId', 'fromBitrateKbps', 'toBitrateKbps'],
    fieldTypes: {
      mediaId: 'string',
      fromBitrateKbps: 'number',
      toBitrateKbps: 'number',
      reason: 'string',
    },
    allowAdditionalProperties: true,
  },
  {
    eventType: 'qoe.buffer_stall',
    version: '1.0.0',
    channel: TELEMETRY_CHANNELS.QOE,
    requiredFields: ['mediaId', 'stallDurationMs'],
    fieldTypes: {
      mediaId: 'string',
      stallDurationMs: 'number',
      fatal: 'boolean',
    },
    allowAdditionalProperties: true,
  },
]);
