import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  INGEST_PROBE_DECISIONS,
  INGEST_PROBE_ERROR_CODES,
  INGEST_PROBE_SCHEMA_VERSION,
  isFfprobeRawFormat,
  isFfprobeRawOutput,
  isFfprobeRawStream,
  isIngestProbeDecision,
  isIngestProbeErrorCode,
  isIngestProbeLoudnessInfo,
  isIngestProbeRecord,
  isIngestProbeValidateInput,
} from '../../index.ts';

describe('ingestProbe contract types and guards', () => {
  it('freezes canonical probe error codes, decisions, and schema version', () => {
    assert.equal(INGEST_PROBE_SCHEMA_VERSION, '1.0.0');
    assert.equal(Object.isFrozen(INGEST_PROBE_ERROR_CODES), true);
    assert.equal(Object.isFrozen(INGEST_PROBE_DECISIONS), true);
    assert.equal(isIngestProbeErrorCode(INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION), true);
    assert.equal(isIngestProbeErrorCode('UNKNOWN'), false);
    assert.equal(isIngestProbeDecision(INGEST_PROBE_DECISIONS.PASSED), true);
    assert.equal(isIngestProbeDecision('unknown'), false);
  });

  it('validates ffprobe raw format, stream, output, loudness, and probe validate input', () => {
    const ffprobeOutput = {
      format: { format_name: 'mov,mp4,m4a,3gp,3g2,mj2', duration: '120.5', size: '1048576', bit_rate: '69610' },
      streams: [
        { index: 0, codec_type: 'video', codec_name: 'h264', width: 1920, height: 1080, r_frame_rate: '24000/1001' },
        { index: 1, codec_type: 'audio', codec_name: 'aac', channels: 2, tags: { language: 'eng' } },
      ],
    };

    assert.equal(isFfprobeRawFormat(ffprobeOutput.format), true);
    assert.equal(isFfprobeRawStream(ffprobeOutput.streams[0]), true);
    assert.equal(isFfprobeRawOutput(ffprobeOutput), true);
    assert.equal(isFfprobeRawOutput({ format: {}, streams: [] }), false);

    assert.equal(isIngestProbeLoudnessInfo({ integratedLufs: -16, truePeakDbtp: -1.5, loudnessRangeLu: 6 }), true);
    assert.equal(isIngestProbeLoudnessInfo({ integratedLufs: 'bad' }), false);

    assert.equal(
      isIngestProbeValidateInput({
        tenantId: 'tenant-1',
        assetId: 'asset-1',
        ffprobeOutput,
        loudness: { integratedLufs: -16 },
      }),
      true,
    );
    assert.equal(isIngestProbeValidateInput({ tenantId: '', assetId: 'a', ffprobeOutput }), false);
  });

  it('validates IngestProbeRecord shape', () => {
    assert.equal(
      isIngestProbeRecord({
        schemaVersion: '1.0.0',
        probeId: 'probe-1',
        assetId: 'asset-1',
        tenantId: 'tenant-1',
        decision: 'passed',
        probeResult: { assetId: 'asset-1' },
        hdr: { isHdr: false },
        violations: [],
        dlqRouted: false,
        probedAt: '2026-01-01T00:00:00.000Z',
      }),
      true,
    );
    assert.equal(isIngestProbeRecord(null), false);
  });
});
