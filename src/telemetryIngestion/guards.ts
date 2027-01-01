import {
  PII_SCRUB_MODES,
  SCHEMA_COMPATIBILITY_MODES,
  TELEMETRY_CHANNELS,
  TELEMETRY_ERROR_CODES,
  type PiiScrubMode,
  type SchemaCompatibilityMode,
  type TelemetryBatchInput,
  type TelemetryChannel,
  type TelemetryErrorCode,
  type TelemetryEventInput,
  type TelemetrySchemaDefinition,
} from './contracts.ts';

const CHANNEL_VALUES: ReadonlySet<string> = new Set(Object.values(TELEMETRY_CHANNELS));
const SCRUB_MODE_VALUES: ReadonlySet<string> = new Set(Object.values(PII_SCRUB_MODES));
const COMPAT_VALUES: ReadonlySet<string> = new Set(Object.values(SCHEMA_COMPATIBILITY_MODES));
const ERROR_CODE_VALUES: ReadonlySet<string> = new Set(Object.values(TELEMETRY_ERROR_CODES));
const FIELD_TYPES: ReadonlySet<string> = new Set([
  'string',
  'number',
  'boolean',
  'object',
  'array',
]);

/** Type guard for plain non-array objects. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** Type guard for `TelemetryChannel`. */
export function isTelemetryChannel(value: unknown): value is TelemetryChannel {
  return typeof value === 'string' && CHANNEL_VALUES.has(value);
}

/** Type guard for `PiiScrubMode`. */
export function isPiiScrubMode(value: unknown): value is PiiScrubMode {
  return typeof value === 'string' && SCRUB_MODE_VALUES.has(value);
}

/** Type guard for `SchemaCompatibilityMode`. */
export function isSchemaCompatibilityMode(value: unknown): value is SchemaCompatibilityMode {
  return typeof value === 'string' && COMPAT_VALUES.has(value);
}

/** Type guard for `TelemetryErrorCode`. */
export function isTelemetryErrorCode(value: unknown): value is TelemetryErrorCode {
  return typeof value === 'string' && ERROR_CODE_VALUES.has(value);
}

/** Type guard for `TelemetryEventInput`. */
export function isTelemetryEventInput(value: unknown): value is TelemetryEventInput {
  if (!isPlainObject(value)) return false;

  const hasRequiredStrings =
    isNonEmptyString(value['eventId']) &&
    isNonEmptyString(value['eventType']) &&
    isNonEmptyString(value['schemaVersion']) &&
    isNonEmptyString(value['occurredAt']);

  if (!hasRequiredStrings || !isPlainObject(value['payload'])) {
    return false;
  }

  if (value['channel'] !== undefined && !isTelemetryChannel(value['channel'])) {
    return false;
  }
  if (value['sessionId'] !== undefined && !isNonEmptyString(value['sessionId'])) {
    return false;
  }

  return true;
}

/** Type guard for `TelemetryBatchInput`. */
export function isTelemetryBatchInput(value: unknown): value is TelemetryBatchInput {
  if (!isPlainObject(value)) return false;
  if (!isNonEmptyString(value['tenantId']) || !isNonEmptyString(value['batchId'])) {
    return false;
  }
  if (!Array.isArray(value['events']) || value['events'].length === 0) {
    return false;
  }

  return value['events'].every((event) => isTelemetryEventInput(event));
}

/** Type guard for `TelemetrySchemaDefinition`. */
export function isTelemetrySchemaDefinition(
  value: unknown,
): value is TelemetrySchemaDefinition {
  if (!isPlainObject(value)) return false;
  if (!isNonEmptyString(value['eventType']) || !isNonEmptyString(value['version'])) {
    return false;
  }
  if (!isTelemetryChannel(value['channel'])) return false;
  if (!Array.isArray(value['requiredFields'])) return false;
  if (!isPlainObject(value['fieldTypes'])) return false;

  const validRequired = value['requiredFields'].every((field) => isNonEmptyString(field));
  const validTypes = Object.values(value['fieldTypes']).every(
    (fieldType) => typeof fieldType === 'string' && FIELD_TYPES.has(fieldType),
  );

  return validRequired && validTypes;
}
