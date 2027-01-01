/** JSON Schema for `TelemetryBatchInput`. */
export const TELEMETRY_BATCH_INPUT_SCHEMA = Object.freeze({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://openclient.dev/schemas/telemetry-batch-input.v1.json',
  title: 'TelemetryBatchInput',
  type: 'object',
  additionalProperties: false,
  required: ['tenantId', 'batchId', 'events'],
  properties: {
    tenantId: { type: 'string', minLength: 1 },
    batchId: { type: 'string', minLength: 1 },
    correlationId: { type: 'string', minLength: 1 },
    piiScrub: {
      type: 'object',
      additionalProperties: false,
      properties: {
        mode: { type: 'string', enum: ['redact', 'hash'] },
        sensitiveKeys: { type: 'array', items: { type: 'string', minLength: 1 } },
        hashSalt: { type: 'string' },
      },
    },
    qoeSampling: {
      type: 'object',
      additionalProperties: false,
      properties: {
        sampleRate: { type: 'number', minimum: 0, maximum: 1 },
        alwaysSampleErrors: { type: 'boolean' },
      },
    },
    events: {
      type: 'array',
      minItems: 1,
      maxItems: 100,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['eventId', 'eventType', 'schemaVersion', 'occurredAt', 'payload'],
        properties: {
          eventId: { type: 'string', minLength: 1 },
          eventType: { type: 'string', minLength: 1 },
          schemaVersion: { type: 'string', minLength: 1 },
          occurredAt: { type: 'string', format: 'date-time' },
          sessionId: { type: 'string', minLength: 1 },
          channel: { type: 'string', enum: ['standard', 'qoe'] },
          payload: { type: 'object' },
        },
      },
    },
  },
} as const);

/** JSON Schema for `TelemetryBatchResult`. */
export const TELEMETRY_BATCH_RESULT_SCHEMA = Object.freeze({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://openclient.dev/schemas/telemetry-batch-result.v1.json',
  title: 'TelemetryBatchResult',
  type: 'object',
  additionalProperties: false,
  required: [
    'schemaVersion',
    'tenantId',
    'batchId',
    'acceptedCount',
    'duplicateCount',
    'droppedSampledCount',
    'queuedRecords',
    'warehouseRecords',
    'auditRecord',
  ],
  properties: {
    schemaVersion: { type: 'string', const: '1.0.0' },
    tenantId: { type: 'string', minLength: 1 },
    batchId: { type: 'string', minLength: 1 },
    acceptedCount: { type: 'integer', minimum: 0 },
    duplicateCount: { type: 'integer', minimum: 0 },
    droppedSampledCount: { type: 'integer', minimum: 0 },
    queuedRecords: { type: 'array' },
    warehouseRecords: { type: 'array' },
    auditRecord: { type: 'object' },
  },
} as const);
