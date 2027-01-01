import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import {
  TELEMETRY_CHANNELS,
  TELEMETRY_ERROR_CODES,
  TelemetryIngestionError,
  TelemetryIngestionService,
  TelemetrySchemaRegistry,
  listWarehouseRecords,
  runTelemetryIngestionCli,
} from '../index.ts';

describe('TelemetryIngestionService & CLI', () => {
  it('ingests valid batch, scrubs PII, samples QoE, and enforces eventId idempotency', async () => {
    const store = createInMemoryDynamoStore(() => 1_767_225_600);
    const registry = new TelemetrySchemaRegistry();
    const audits: SecurityAuditRecord[] = [];
    const service = new TelemetryIngestionService(
      store,
      registry,
      () => 1_767_225_600,
      (record) => audits.push(record),
    );

    const batch = {
      tenantId: 'tenant-1',
      batchId: 'batch-1',
      qoeSampling: { sampleRate: 0 },
      events: [
        {
          eventId: 'evt-1',
          eventType: 'playback.heartbeat',
          schemaVersion: '1.0.0',
          occurredAt: '2026-01-01T00:00:00.000Z',
          payload: {
            mediaId: 'm-1',
            positionSeconds: 15,
            state: 'playing',
            email: 'viewer@example.com',
          },
        },
        {
          eventId: 'evt-qoe-drop',
          eventType: 'qoe.abr_switch',
          schemaVersion: '1.0.0',
          occurredAt: '2026-01-01T00:00:01.000Z',
          payload: {
            mediaId: 'm-1',
            fromBitrateKbps: 800,
            toBitrateKbps: 1400,
          },
        },
      ],
    };

    const first = await service.ingestBatch(batch);
    assert.equal(first.acceptedCount, 1);
    assert.equal(first.duplicateCount, 0);
    assert.equal(first.droppedSampledCount, 1);
    assert.equal(first.warehouseRecords[0]?.payload['email'], '[REDACTED]');
    assert.equal(audits.length, 1);

    const replay = await service.ingestBatch(batch);
    assert.equal(replay.acceptedCount, 0);
    assert.equal(replay.duplicateCount, 1);
    assert.equal(replay.droppedSampledCount, 1);

    const stored = await listWarehouseRecords(store, 'tenant-1', TELEMETRY_CHANNELS.STANDARD);
    assert.equal(stored.length, 1);
    assert.equal(stored[0]?.eventId, 'evt-1');
  });

  it('rejects invalid batch inputs with typed TelemetryIngestionError', async () => {
    const store = createInMemoryDynamoStore(() => 1_767_225_600);
    const service = new TelemetryIngestionService(
      store,
      new TelemetrySchemaRegistry(),
      () => 1_767_225_600,
      () => {},
    );

    await assert.rejects(
      () => service.ingestBatch({ tenantId: 't-1', batchId: 'b-1', events: [] }),
      (err: unknown) =>
        err instanceof TelemetryIngestionError &&
        err.telemetryCode === TELEMETRY_ERROR_CODES.INVALID_INPUT,
    );
  });

  it('runs CLI with stdin JSON and returns exitCode 0 on valid input or 1 on error', async () => {
    const helpRes = await runTelemetryIngestionCli(['--help']);
    assert.equal(helpRes.exitCode, 0);
    assert.match(helpRes.stdout, /telemetry-ingestion/);

    const okRes = await runTelemetryIngestionCli(
      ['--pii-mode', 'hash', '--qoe-rate', '1'],
      JSON.stringify({
        tenantId: 'tenant-cli',
        batchId: 'batch-cli',
        events: [
          {
            eventId: 'evt-cli-1',
            eventType: 'playback.error',
            schemaVersion: '1.0.0',
            occurredAt: '2026-01-01T00:00:00.000Z',
            payload: {
              mediaId: 'm-1',
              errorCode: 'NET_TIMEOUT',
              fatal: true,
              ip: '10.1.2.3',
            },
          },
        ],
      }),
    );
    assert.equal(okRes.exitCode, 0);
    assert.match(okRes.stdout, /sha256:/);

    const errRes = await runTelemetryIngestionCli(['--qoe-rate', '2']);
    assert.equal(errRes.exitCode, 1);
    assert.match(errRes.stderr, /TELEMETRY_INVALID_INPUT/);
  });
});
