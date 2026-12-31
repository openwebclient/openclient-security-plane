import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INGEST_INTAKE_STATUSES, type IngestManifestRecord, type ProbeResult } from '#contracts/index';
import { toManifestDynamoRecord } from '#src/services/ingestIntakeParsers';
import { createInMemoryDynamoStore, type DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import {
  INGEST_TRANSCODE_AUDIT_EVENTS,
  IngestTranscodeError,
  IngestTranscodeService,
  TRANSCODE_ERROR_CODES,
} from '../index.ts';

function makeManifest(status: IngestManifestRecord['status']): IngestManifestRecord {
  return {
    schemaVersion: '1.0.0',
    assetId: 'asset-1',
    tenantId: 'tenant-1',
    idempotencyKey: 'idem-1',
    objectKey: 'ingest/tenant-1/asset-1/source.mp4',
    filename: 'source.mp4',
    contentType: 'video/mp4',
    fileSizeBytes: 12_000_000,
    checksumSha256: 'a'.repeat(64),
    status,
    malwareScanStatus: 'clean',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const probeResult: ProbeResult = {
  schemaVersion: '1.0.0',
  assetId: 'asset-1',
  probeId: 'probe-1',
  containerFormat: 'mp4',
  durationMs: 60_000,
  fileSizeBytes: 12_000_000,
  streams: [
    { index: 0, kind: 'video', codec: 'h264', width: 1_920, height: 1_080, frameRate: 24 },
    { index: 1, kind: 'audio', codec: 'aac', channels: 2, language: 'en' },
  ],
  probedAt: '2026-01-01T00:00:00.000Z',
};

describe('IngestTranscodeService', () => {
  it('plans, persists, and retrieves a deterministic transcode job and manifest', async () => {
    const store = createInMemoryDynamoStore(() => 1_767_225_600);
    await store.putItem(toManifestDynamoRecord(makeManifest(INGEST_INTAKE_STATUSES.READY)));
    const audits: SecurityAuditRecord[] = [];
    const service = new IngestTranscodeService(store, () => 1_767_225_600, (rec) => audits.push(rec));

    const result = await service.planAndPersistFanout({
      tenantId: 'tenant-1',
      assetId: 'asset-1',
      probeResult,
      correlationId: 'corr-1',
    });

    assert.equal(result.job.status, 'queued');
    assert.equal(result.auditDecision.selectedRungIds.length, 5);
    assert.equal(audits.length, 1);
    assert.equal(audits[0]?.eventType, INGEST_TRANSCODE_AUDIT_EVENTS.FANOUT_PLANNED);

    const loaded = await service.getJob('tenant-1', 'asset-1', result.job.jobId);
    assert.deepEqual(loaded, result.job);
    assert.equal(await service.getJob('tenant-1', 'asset-1', 'missing-job'), null);
  });

  it('rejects invalid input, missing assets, and non-ready assets fail-closed', async () => {
    const store = createInMemoryDynamoStore(() => 1_767_225_600);
    const service = new IngestTranscodeService(store, () => 1_767_225_600, () => {});

    await assert.rejects(
      () => service.planAndPersistFanout({}),
      (err: unknown) =>
        err instanceof IngestTranscodeError && err.code === TRANSCODE_ERROR_CODES.INVALID_INPUT,
    );

    await assert.rejects(
      () => service.planAndPersistFanout({ tenantId: 'tenant-1', assetId: 'asset-1', probeResult }),
      (err: unknown) =>
        err instanceof IngestTranscodeError && err.code === TRANSCODE_ERROR_CODES.ASSET_NOT_FOUND,
    );

    await store.putItem(toManifestDynamoRecord(makeManifest(INGEST_INTAKE_STATUSES.QUARANTINED)));
    await assert.rejects(
      () => service.planAndPersistFanout({ tenantId: 'tenant-1', assetId: 'asset-1', probeResult }),
      (err: unknown) =>
        err instanceof IngestTranscodeError && err.code === TRANSCODE_ERROR_CODES.ASSET_NOT_READY,
    );
  });

  it('wraps persistence failures in retryable IngestTranscodeError with IngestError', async () => {
    const baseStore = createInMemoryDynamoStore(() => 1_767_225_600);
    await baseStore.putItem(toManifestDynamoRecord(makeManifest(INGEST_INTAKE_STATUSES.READY)));
    const failingStore: DynamoDocumentStore = {
      ...baseStore,
      putItem: async () => {
        throw new Error('Dynamo unavailable');
      },
    };
    const service = new IngestTranscodeService(failingStore, () => 1_767_225_600, () => {});

    await assert.rejects(
      () => service.planAndPersistFanout({ tenantId: 'tenant-1', assetId: 'asset-1', probeResult }),
      (err: unknown) =>
        err instanceof IngestTranscodeError &&
        err.code === TRANSCODE_ERROR_CODES.PERSISTENCE_FAILED &&
        err.retryable === true &&
        err.ingestError?.code === TRANSCODE_ERROR_CODES.PERSISTENCE_FAILED,
    );
  });
});
