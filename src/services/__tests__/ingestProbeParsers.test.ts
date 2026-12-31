import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INGEST_PROBE_DECISIONS, INGEST_PROBE_SCHEMA_VERSION } from '#contracts/index';
import { buildProbeIngestError } from '#src/ingestProbe/index';
import {
  parseIngestProbeRecord,
  toProbeDlqDynamoRecord,
  toProbeDynamoRecord,
} from '../ingestProbeParsers.ts';

describe('ingestProbeParsers', () => {
  const sampleRecord = {
    schemaVersion: INGEST_PROBE_SCHEMA_VERSION,
    probeId: 'probe-abc',
    assetId: 'asset-1',
    tenantId: 'tenant-1',
    decision: INGEST_PROBE_DECISIONS.PASSED,
    probeResult: {
      schemaVersion: '1.0.0',
      assetId: 'asset-1',
      probeId: 'probe-abc',
      containerFormat: 'mp4',
      durationMs: 60_000,
      fileSizeBytes: 1_024_000,
      streams: [{ index: 0, kind: 'video' as const, codec: 'h264', width: 1920, height: 1080 }],
      probedAt: '2026-01-01T00:00:00.000Z',
    },
    hdr: { isHdr: false },
    violations: [],
    dlqRouted: false,
    probedAt: '2026-01-01T00:00:00.000Z',
  };

  it('round-trips IngestProbeRecord to/from DynamoDB item', () => {
    const item = toProbeDynamoRecord(sampleRecord);
    assert.equal(item['pk'], 'INGEST_ASSET#tenant-1#asset-1');
    assert.equal(item['sk'], 'PROBE');
    assert.deepEqual(parseIngestProbeRecord(item), sampleRecord);
    assert.equal(parseIngestProbeRecord(null), null);
    assert.equal(parseIngestProbeRecord({ pk: 'x', sk: 'y', record: { bad: true } }), null);
  });

  it('formats DLQ DynamoDB record with IngestError', () => {
    const err = buildProbeIngestError({
      errorId: 'err-1',
      code: 'INGEST_PROBE_POLICY_VIOLATION',
      message: 'Bitrate too high',
      occurredAt: '2026-01-01T00:00:00.000Z',
      assetId: 'asset-1',
    });
    const dlqItem = toProbeDlqDynamoRecord('tenant-1', 'asset-1', 'probe-abc', err);
    assert.equal(dlqItem['pk'], 'INGEST_ASSET#tenant-1#asset-1');
    assert.equal(dlqItem['sk'], 'PROBE_DLQ#probe-abc');
    assert.deepEqual(dlqItem['ingestError'], err);
  });
});
