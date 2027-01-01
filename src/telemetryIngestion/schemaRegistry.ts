import { DEFAULT_TELEMETRY_SCHEMAS, TELEMETRY_LIMITS } from './constants.ts';
import {
  SCHEMA_COMPATIBILITY_MODES,
  TELEMETRY_ERROR_CODES,
  type SchemaCompatibilityMode,
  type TelemetryEventInput,
  type TelemetryFieldType,
  type TelemetrySchemaDefinition,
} from './contracts.ts';
import { isPlainObject, isTelemetrySchemaDefinition } from './guards.ts';
import { TelemetryIngestionError } from './TelemetryIngestionError.ts';

function matchesFieldType(value: unknown, expected: TelemetryFieldType): boolean {
  if (expected === 'string') return typeof value === 'string';
  if (expected === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (expected === 'boolean') return typeof value === 'boolean';
  if (expected === 'array') return Array.isArray(value);
  return isPlainObject(value);
}
function schemaKey(eventType: string, version: string): string {
  return `${eventType}@${version}`;
}

function assertBackwardCompatible(
  prior: TelemetrySchemaDefinition,
  next: TelemetrySchemaDefinition,
): void {
  const priorRequired = new Set(prior.requiredFields);
  for (const field of next.requiredFields) {
    if (!priorRequired.has(field)) {
      throw new TelemetryIngestionError({
        code: TELEMETRY_ERROR_CODES.SCHEMA_INCOMPATIBLE,
        message: `Schema "${next.eventType}@${next.version}" adds new required field "${field}" incompatible with "${prior.version}".`,
      });
    }
  }

  for (const [field, priorType] of Object.entries(prior.fieldTypes)) {
    const nextType = next.fieldTypes[field];
    if (nextType !== undefined && nextType !== priorType) {
      throw new TelemetryIngestionError({
        code: TELEMETRY_ERROR_CODES.SCHEMA_INCOMPATIBLE,
        message: `Schema "${next.eventType}@${next.version}" changes field "${field}" type from "${priorType}" to "${nextType}".`,
      });
    }
  }
}

/**
 * In-memory deterministic schema registry supporting versioned telemetry contracts
 * and backward/strict compatibility enforcement.
 */
export class TelemetrySchemaRegistry {
  private readonly schemas = new Map<string, TelemetrySchemaDefinition>();
  private readonly latestByType = new Map<string, TelemetrySchemaDefinition>();

  public constructor(initialSchemas: readonly TelemetrySchemaDefinition[] = DEFAULT_TELEMETRY_SCHEMAS) {
    for (const schema of initialSchemas) {
      this.register(schema, SCHEMA_COMPATIBILITY_MODES.STRICT);
    }
  }

  public register(
    definition: TelemetrySchemaDefinition,
    mode: SchemaCompatibilityMode = SCHEMA_COMPATIBILITY_MODES.BACKWARD,
  ): void {
    if (!isTelemetrySchemaDefinition(definition)) {
      throw new TelemetryIngestionError({
        code: TELEMETRY_ERROR_CODES.INVALID_INPUT,
        message: 'Invalid TelemetrySchemaDefinition provided to registry.',
      });
    }

    const key = schemaKey(definition.eventType, definition.version);
    if (this.schemas.has(key)) {
      throw new TelemetryIngestionError({
        code: TELEMETRY_ERROR_CODES.SCHEMA_INCOMPATIBLE,
        message: `Schema "${key}" is already registered.`,
      });
    }

    const prior = this.latestByType.get(definition.eventType);
    if (prior !== undefined && mode === SCHEMA_COMPATIBILITY_MODES.BACKWARD) {
      assertBackwardCompatible(prior, definition);
    }
    this.schemas.set(key, definition);
    this.latestByType.set(definition.eventType, definition);
  }

  public resolve(eventType: string, version: string): TelemetrySchemaDefinition {
    const found = this.schemas.get(schemaKey(eventType, version));
    if (!found) {
      throw new TelemetryIngestionError({
        code: TELEMETRY_ERROR_CODES.SCHEMA_NOT_FOUND,
        message: `No telemetry schema registered for "${eventType}@${version}".`,
      });
    }
    return found;
  }

  private validateFields(event: TelemetryEventInput, schema: TelemetrySchemaDefinition): void {
    for (const requiredField of schema.requiredFields) {
      const value = event.payload[requiredField];
      if (value === undefined || value === null) {
        throw new TelemetryIngestionError({
          code: TELEMETRY_ERROR_CODES.SCHEMA_VALIDATION_FAILED,
          message: `Event "${event.eventId}" missing required field "${requiredField}" for "${schema.eventType}@${schema.version}".`,
        });
      }
    }

    for (const [key, value] of Object.entries(event.payload)) {
      const expectedType = schema.fieldTypes[key];
      if (expectedType === undefined && schema.allowAdditionalProperties === false) {
        throw new TelemetryIngestionError({
          code: TELEMETRY_ERROR_CODES.SCHEMA_VALIDATION_FAILED,
          message: `Event "${event.eventId}" contains disallowed field "${key}" for "${schema.eventType}@${schema.version}".`,
        });
      }

      if (expectedType !== undefined && !matchesFieldType(value, expectedType)) {
        throw new TelemetryIngestionError({
          code: TELEMETRY_ERROR_CODES.SCHEMA_VALIDATION_FAILED,
          message: `Event "${event.eventId}" field "${key}" expected "${expectedType}".`,
        });
      }
    }
  }

  public validateEvent(event: TelemetryEventInput): TelemetrySchemaDefinition {
    const payloadBytes = Buffer.byteLength(JSON.stringify(event.payload), 'utf8');
    if (payloadBytes > TELEMETRY_LIMITS.maxEventPayloadBytes) {
      throw new TelemetryIngestionError({
        code: TELEMETRY_ERROR_CODES.PAYLOAD_TOO_LARGE,
        message: `Event "${event.eventId}" payload (${payloadBytes} bytes) exceeds limit (${TELEMETRY_LIMITS.maxEventPayloadBytes} bytes).`,
      });
    }

    const schema = this.resolve(event.eventType, event.schemaVersion);
    this.validateFields(event, schema);
    return schema;
  }

  public listSchemas(): readonly TelemetrySchemaDefinition[] {
    return Array.from(this.schemas.values()).sort((a, b) =>
      schemaKey(a.eventType, a.version).localeCompare(schemaKey(b.eventType, b.version)),
    );
  }
}
