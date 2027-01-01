import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INGEST_INTAKE_STATUSES } from '#contracts/index';
import { toManifestDynamoRecord } from '#src/services/ingestIntakeParsers';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import {
  IngestTrickplaySubtitlesError,
  IngestTrickplaySubtitlesService,
  TRICKPLAY_SUBTITLE_ERROR_CODES,
} from '../index.ts';

const PROBE_FIXTURE = {
  schemaVersion: '1.0.0',
  assetId: 'asset-svc-1',
  probeId: 'probe-svc-1',
  containerFormat: 'mp4',
  durationMs: 30_000,
  fileSizeBytes: 5_000_000,
  streams: [{ index: 0, kind: 'video' as const, codec: 'h264', width: 1_280, height: 720 }],
  probedAt: '2026-01-01T00:00:00.000Z',
};

describe('IngestTrickplaySubtitlesService', () => {
  it('persists trickplay + normalized subtitle artifacts and emits audit without raw content', async () => {
    const store = createInMemoryDynamoStore(() => 1_767_225_600);
    await store.putItem(
      toManifestDynamoRecord({
        schemaVersion: '1.0.0',
        assetId: 'asset-svc-1',
        tenantId: 'tenant-1',
        idempotencyKey: 'idem-1',
        objectKey: 'ingest/tenant-1/asset-svc-1/source.mp4',
        filename: 'source.mp4',
        contentType: 'video/mp4',
        fileSizeBytes: 5_000_000,
        checksumSha256: '0'.repeat(64),
        status: INGEST_INTAKE_STATUSES.READY,
        malwareScanStatus: 'clean',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    const audits: SecurityAuditRecord[] = [];
    const service = new IngestTrickplaySubtitlesService(
      store,
      () => 1_767_225_600,
      (record) => audits.push(record),
    );

    const result = await service.processAndPersist({
      tenantId: 'tenant-1',
      assetId: 'asset-svc-1',
      probeResult: PROBE_FIXTURE,
      subtitles: [
        {
          sourceFormat: 'srt',
          language: 'eng',
          rawContent: '1\n00:00:01,000 --> 00:00:02,000\nSecret dialogue\n',
        },
      ],
    });

    assert.equal(result.trickplay.frameCount, 3);
    assert.equal(result.subtitles[0]?.bcp47Tag, 'en');
    const fetched = await service.getTrickplayArtifact('tenant-1', 'asset-svc-1', result.trickplay.artifactId);
    assert.equal(fetched?.artifactId, result.trickplay.artifactId);
    assert.equal(audits.length, 1);
    assert.equal(JSON.stringify(audits).includes('Secret dialogue'), false);
  });

  it('fails closed when asset is missing, not ready, or input is invalid', async () => {
    const store = createInMemoryDynamoStore(() => 1_767_225_600);
    const service = new IngestTrickplaySubtitlesService(store, () => 1_767_225_600, () => {});

    await assert.rejects(
      () => service.processAndPersist({ bad: true }),
      (err: unknown) =>
        err instanceof IngestTrickplaySubtitlesError &&
        err.code === TRICKPLAY_SUBTITLE_ERROR_CODES.INVALID_INPUT,
    );

    await assert.rejects(
      () => service.processAndPersist({ tenantId: 'tenant-1', assetId: 'asset-svc-1', probeResult: PROBE_FIXTURE }),
      (err: unknown) =>
        err instanceof IngestTrickplaySubtitlesError &&
        err.code === TRICKPLAY_SUBTITLE_ERROR_CODES.ASSET_NOT_FOUND,
    );

    await store.putItem(
      toManifestDynamoRecord({
        schemaVersion: '1.0.0',
        assetId: 'asset-svc-1',
        tenantId: 'tenant-1',
        idempotencyKey: 'idem-2',
        objectKey: 'ingest/tenant-1/asset-svc-1/source.mp4',
        filename: 'source.mp4',
        contentType: 'video/mp4',
        fileSizeBytes: 5_000_000,
        checksumSha256: '0'.repeat(64),
        status: INGEST_INTAKE_STATUSES.PENDING_UPLOAD,
        malwareScanStatus: 'pending',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    await assert.rejects(
      () => service.processAndPersist({ tenantId: 'tenant-1', assetId: 'asset-svc-1', probeResult: PROBE_FIXTURE }),
      (err: unknown) =>
        err instanceof IngestTrickplaySubtitlesError &&
        err.code === TRICKPLAY_SUBTITLE_ERROR_CODES.ASSET_NOT_READY,
    );
  });
});
