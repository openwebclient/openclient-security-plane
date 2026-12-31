import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  INGEST_TRANSCODE_SCHEMA_VERSION,
  isDrmSystem,
  isLadderComplexityTier,
  isPackagingFormat,
  isSubtitleTargetFormat,
  isTranscodeFanoutInput,
  isTranscodeMode,
  LADDER_COMPLEXITY_TIERS,
  SUBTITLE_TARGET_FORMATS,
  TRANSCODE_AUDIT_DECISION_SCHEMA,
  TRANSCODE_ERROR_CODES,
  TRANSCODE_FANOUT_INPUT_SCHEMA,
  TRANSCODE_MODES,
} from '../index.ts';

describe('ingestTranscode contracts and guards', () => {
  it('freezes canonical enums and schema version', () => {
    assert.equal(INGEST_TRANSCODE_SCHEMA_VERSION, '1.0.0');
    assert.equal(Object.isFrozen(TRANSCODE_ERROR_CODES), true);
    assert.equal(Object.isFrozen(TRANSCODE_MODES), true);
    assert.equal(Object.isFrozen(LADDER_COMPLEXITY_TIERS), true);
    assert.equal(Object.isFrozen(SUBTITLE_TARGET_FORMATS), true);
    assert.equal(Object.isFrozen(TRANSCODE_FANOUT_INPUT_SCHEMA), true);
    assert.equal(Object.isFrozen(TRANSCODE_AUDIT_DECISION_SCHEMA), true);
  });

  it('validates enum type guards', () => {
    assert.equal(isTranscodeMode('ci'), true);
    assert.equal(isTranscodeMode('prod'), true);
    assert.equal(isTranscodeMode('staging'), false);

    assert.equal(isLadderComplexityTier('low'), true);
    assert.equal(isLadderComplexityTier('extreme'), false);

    assert.equal(isSubtitleTargetFormat('webvtt'), true);
    assert.equal(isSubtitleTargetFormat('ttml'), true);
    assert.equal(isSubtitleTargetFormat('srt'), false);

    assert.equal(isPackagingFormat('cmaf'), true);
    assert.equal(isPackagingFormat('hls'), true);
    assert.equal(isPackagingFormat('dash'), true);
    assert.equal(isPackagingFormat('mp4'), false);

    assert.equal(isDrmSystem('widevine'), true);
    assert.equal(isDrmSystem('clearkey'), true);
    assert.equal(isDrmSystem('unknown'), false);
  });

  it('validates TranscodeFanoutInput payloads strictly', () => {
    const valid = {
      tenantId: 'tenant-1',
      assetId: 'asset-1',
      probeResult: {
        schemaVersion: '1.0.0',
        assetId: 'asset-1',
        probeId: 'probe-1',
        containerFormat: 'mp4',
        durationMs: 60_000,
        fileSizeBytes: 10_000_000,
        streams: [],
        probedAt: '2026-01-01T00:00:00.000Z',
      },
      mode: 'ci',
      packagingFormat: 'cmaf',
      complexityTier: 'high',
      subtitleTargetFormat: 'webvtt',
      complexityScore: 1.2,
    };

    assert.equal(isTranscodeFanoutInput(valid), true);
    assert.equal(isTranscodeFanoutInput(null), false);
    assert.equal(isTranscodeFanoutInput({ ...valid, tenantId: '   ' }), false);
    assert.equal(isTranscodeFanoutInput({ ...valid, mode: 'invalid' }), false);
    assert.equal(isTranscodeFanoutInput({ ...valid, complexityScore: Number.NaN }), false);
  });
});
