import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildTranscodeFanoutPlan,
  LADDER_COMPLEXITY_TIERS,
  SUBTITLE_TARGET_FORMATS,
  TRANSCODE_MODES,
  type TranscodeFanoutInput,
} from '../index.ts';

describe('golden fixture determinism', () => {
  const goldenInput: TranscodeFanoutInput = {
    tenantId: 'tenant-golden',
    assetId: 'asset-golden-001',
    mode: TRANSCODE_MODES.PROD,
    packagingFormat: 'cmaf',
    complexityTier: LADDER_COMPLEXITY_TIERS.HIGH,
    subtitleTargetFormat: SUBTITLE_TARGET_FORMATS.WEBVTT,
    segmentDurationSeconds: 6,
    probeResult: {
      schemaVersion: '1.0.0',
      assetId: 'asset-golden-001',
      probeId: 'probe-golden-001',
      containerFormat: 'mp4',
      durationMs: 180_000,
      fileSizeBytes: 120_000_000,
      streams: [
        { index: 0, kind: 'video', codec: 'h264', width: 1_920, height: 1_080, frameRate: 24 },
        { index: 1, kind: 'audio', codec: 'eac3', channels: 6, language: 'en' },
        { index: 2, kind: 'subtitle', codec: 'subrip', language: 'en' },
      ],
      probedAt: '2026-01-01T00:00:00.000Z',
    },
  };

  it('produces bit-for-bit identical ladders, manifests, and audit decisions across runs', () => {
    const first = buildTranscodeFanoutPlan(
      goldenInput,
      goldenInput.tenantId,
      goldenInput.assetId,
      '2026-01-01T00:00:00.000Z',
    );
    const second = buildTranscodeFanoutPlan(
      goldenInput,
      goldenInput.tenantId,
      goldenInput.assetId,
      '2026-01-01T00:00:00.000Z',
    );

    assert.deepEqual(first, second);
    assert.deepEqual(first.auditDecision.selectedRungIds, ['240p', '360p', '480p', '720p', '1080p']);
    assert.deepEqual(first.auditDecision.skippedRungIds, ['2160p']);
    assert.deepEqual(first.auditDecision.drmSystems, ['widevine', 'fairplay']);
    assert.equal(first.audioTracks.length, 2);
    assert.equal(first.subtitleTracks[0]?.conversionRequired, true);
  });
});
