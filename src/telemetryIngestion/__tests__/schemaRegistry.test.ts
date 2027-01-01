import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  SCHEMA_COMPATIBILITY_MODES,
  TELEMETRY_CHANNELS,
  TELEMETRY_ERROR_CODES,
  TelemetryIngestionError,
  TelemetrySchemaRegistry,
} from '../index.ts';

describe('TelemetrySchemaRegistry', () => {
  it('validates built-in playback.heartbeat schema', () => {
    const registry = new TelemetrySchemaRegistry();
    const schema = registry.validateEvent({
      eventId: 'evt-1',
      eventType: 'playback.heartbeat',
      schemaVersion: '1.0.0',
      occurredAt: '2026-01-01T00:00:00.000Z',
      payload: {
        mediaId: 'media-1',
        positionSeconds: 42,
        state: 'playing',
      },
    });

    assert.equal(schema.channel, TELEMETRY_CHANNELS.STANDARD);
    assert.ok(registry.listSchemas().length >= 4);
  });

  it('rejects unknown schema with SCHEMA_NOT_FOUND', () => {
    const registry = new TelemetrySchemaRegistry();
    assert.throws(
      () =>
        registry.validateEvent({
          eventId: 'evt-2',
          eventType: 'unknown.event',
          schemaVersion: '1.0.0',
          occurredAt: '2026-01-01T00:00:00.000Z',
          payload: {},
        }),
      (err: unknown) =>
        err instanceof TelemetryIngestionError &&
        err.telemetryCode === TELEMETRY_ERROR_CODES.SCHEMA_NOT_FOUND &&
        err.statusCode === 422,
    );
  });

  it('rejects missing required fields and wrong field types', () => {
    const registry = new TelemetrySchemaRegistry();
    assert.throws(
      () =>
        registry.validateEvent({
          eventId: 'evt-3',
          eventType: 'playback.heartbeat',
          schemaVersion: '1.0.0',
          occurredAt: '2026-01-01T00:00:00.000Z',
          payload: { mediaId: 'media-1', positionSeconds: 'bad', state: 'playing' },
        }),
      (err: unknown) =>
        err instanceof TelemetryIngestionError &&
        err.telemetryCode === TELEMETRY_ERROR_CODES.SCHEMA_VALIDATION_FAILED,
    );
  });

  it('enforces backward compatibility when registering newer schema versions', () => {
    const registry = new TelemetrySchemaRegistry();
    registry.register(
      {
        eventType: 'playback.heartbeat',
        version: '1.1.0',
        channel: TELEMETRY_CHANNELS.STANDARD,
        requiredFields: ['mediaId', 'positionSeconds', 'state'],
        fieldTypes: {
          mediaId: 'string',
          positionSeconds: 'number',
          state: 'string',
          bufferHealthMs: 'number',
        },
        allowAdditionalProperties: false,
      },
      SCHEMA_COMPATIBILITY_MODES.BACKWARD,
    );

    assert.throws(
      () =>
        registry.register(
          {
            eventType: 'playback.heartbeat',
            version: '2.0.0',
            channel: TELEMETRY_CHANNELS.STANDARD,
            requiredFields: ['mediaId', 'positionSeconds', 'state', 'newRequired'],
            fieldTypes: {
              mediaId: 'string',
              positionSeconds: 'number',
              state: 'string',
              newRequired: 'string',
            },
          },
          SCHEMA_COMPATIBILITY_MODES.BACKWARD,
        ),
      (err: unknown) =>
        err instanceof TelemetryIngestionError &&
        err.telemetryCode === TELEMETRY_ERROR_CODES.SCHEMA_INCOMPATIBLE,
    );
  });

  it('rejects oversized payloads with PAYLOAD_TOO_LARGE', () => {
    const registry = new TelemetrySchemaRegistry();
    assert.throws(
      () =>
        registry.validateEvent({
          eventId: 'evt-big',
          eventType: 'playback.heartbeat',
          schemaVersion: '1.0.0',
          occurredAt: '2026-01-01T00:00:00.000Z',
          payload: {
            mediaId: 'media-1',
            positionSeconds: 1,
            state: 'playing',
            blob: 'x'.repeat(40_000),
          },
        }),
      (err: unknown) =>
        err instanceof TelemetryIngestionError &&
        err.telemetryCode === TELEMETRY_ERROR_CODES.PAYLOAD_TOO_LARGE &&
        err.statusCode === 413,
    );
  });
});
