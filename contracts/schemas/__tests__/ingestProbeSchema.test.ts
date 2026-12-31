import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  INGEST_PROBE_DECISIONS,
  INGEST_PROBE_ERROR_CODES,
  INGEST_PROBE_RECORD_SCHEMA,
  INGEST_PROBE_SCHEMA_VERSION,
  isIngestProbeRecord,
  PROBE_RESULT_SCHEMA,
  validateAgainstSchema,
} from '../../index.ts';

describe('INGEST_PROBE_RECORD_SCHEMA', () => {
  const validRecord = {
    schemaVersion: INGEST_PROBE_SCHEMA_VERSION,
    probeId: 'probe-asset-1',
    assetId: 'asset-1',
    tenantId: 'tenant-1',
    decision: INGEST_PROBE_DECISIONS.PASSED,
    probeResult: {
      schemaVersion: '1.0.0',
      assetId: 'asset-1',
      probeId: 'probe-asset-1',
      containerFormat: 'mp4',
      durationMs: 120_000,
      fileSizeBytes: 1_048_576,
      streams: [
        { index: 0, kind: 'video', codec: 'h264', bitrateBps: 4_000_000, width: 1920, height: 1080, frameRate: 23.976 },
        { index: 1, kind: 'audio', codec: 'aac', bitrateBps: 192_000, channels: 2, language: 'eng' },
      ],
      probedAt: '2026-01-01T00:00:00.000Z',
    },
    hdr: { isHdr: false },
    loudness: { integratedLufs: -16, truePeakDbtp: -1.5, loudnessRangeLu: 6 },
    violations: [],
    dlqRouted: false,
    probedAt: '2026-01-01T00:00:00.000Z',
  };

  it('defines canonical Draft 2020-12 schema properties and validates nested ProbeResult', () => {
    assert.equal(INGEST_PROBE_RECORD_SCHEMA.title, 'IngestProbeRecord');
    assert.equal(isIngestProbeRecord(validRecord), true);
    assert.equal(
      INGEST_PROBE_RECORD_SCHEMA.required.every((k) => k in validRecord),
      true,
    );
    assert.deepEqual(validateAgainstSchema(validRecord.probeResult, PROBE_RESULT_SCHEMA), []);
  });

  it('exposes enum constraints for decision and violation error codes', () => {
    assert.deepEqual(INGEST_PROBE_RECORD_SCHEMA.properties.decision.enum, Object.values(INGEST_PROBE_DECISIONS));
    assert.deepEqual(
      INGEST_PROBE_RECORD_SCHEMA.properties.violations.items.properties.code.enum,
      Object.values(INGEST_PROBE_ERROR_CODES),
    );
  });
});
