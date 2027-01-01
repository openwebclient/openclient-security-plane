import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TELEMETRY_CHANNELS,
  TELEMETRY_ERROR_CODES,
  TelemetryIngestionError,
  evaluateQoeSample,
} from '../index.ts';

describe('evaluateQoeSample', () => {
  const baseQoeEvent = {
    eventId: 'qoe-1',
    eventType: 'qoe.abr_switch',
    schemaVersion: '1.0.0',
    occurredAt: '2026-01-01T00:00:00.000Z',
    sessionId: 'sess-123',
    payload: {
      mediaId: 'm-1',
      fromBitrateKbps: 800,
      toBitrateKbps: 1400,
    },
  };

  it('always samples standard channel events at rate 1', () => {
    const decision = evaluateQoeSample({
      tenantId: 'tenant-a',
      event: baseQoeEvent,
      schemaChannel: TELEMETRY_CHANNELS.STANDARD,
      config: { sampleRate: 0 },
    });

    assert.equal(decision.channel, TELEMETRY_CHANNELS.STANDARD);
    assert.equal(decision.sampled, true);
    assert.equal(decision.sampleRate, 1);
  });

  it('deterministically drops or keeps QoE events by sampleRate', () => {
    const dropped = evaluateQoeSample({
      tenantId: 'tenant-a',
      event: baseQoeEvent,
      schemaChannel: TELEMETRY_CHANNELS.QOE,
      config: { sampleRate: 0 },
    });
    const kept = evaluateQoeSample({
      tenantId: 'tenant-a',
      event: baseQoeEvent,
      schemaChannel: TELEMETRY_CHANNELS.QOE,
      config: { sampleRate: 1 },
    });

    assert.equal(dropped.sampled, false);
    assert.equal(kept.sampled, true);
  });

  it('always samples fatal errors when alwaysSampleErrors is enabled', () => {
    const decision = evaluateQoeSample({
      tenantId: 'tenant-a',
      event: {
        ...baseQoeEvent,
        payload: { mediaId: 'm-1', stallDurationMs: 5000, fatal: true },
      },
      schemaChannel: TELEMETRY_CHANNELS.QOE,
      config: { sampleRate: 0, alwaysSampleErrors: true },
    });

    assert.equal(decision.sampled, true);
  });

  it('rejects out-of-range sampleRate values', () => {
    assert.throws(
      () =>
        evaluateQoeSample({
          tenantId: 'tenant-a',
          event: baseQoeEvent,
          schemaChannel: TELEMETRY_CHANNELS.QOE,
          config: { sampleRate: 1.5 },
        }),
      (err: unknown) =>
        err instanceof TelemetryIngestionError &&
        err.telemetryCode === TELEMETRY_ERROR_CODES.INVALID_INPUT,
    );
  });
});
