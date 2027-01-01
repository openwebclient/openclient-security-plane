import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ProbeResult } from '#contracts/index';
import {
  buildPerTitleLadder,
  IngestTranscodeError,
  LADDER_COMPLEXITY_TIERS,
  TRANSCODE_ERROR_CODES,
} from '../index.ts';

function makeProbe(width: number, height: number, includeVideo = true): ProbeResult {
  return {
    schemaVersion: '1.0.0',
    assetId: 'asset-1',
    probeId: 'probe-1',
    containerFormat: 'mp4',
    durationMs: 120_000,
    fileSizeBytes: 50_000_000,
    streams: [
      ...(includeVideo
        ? [{ index: 0, kind: 'video' as const, codec: 'h264', width, height, frameRate: 24 }]
        : []),
      { index: 1, kind: 'audio' as const, codec: 'aac', channels: 2 },
    ],
    probedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('buildPerTitleLadder', () => {
  it('avoids upscaling above source 720p resolution and records skipped rungs', () => {
    const plan = buildPerTitleLadder({
      probeResult: makeProbe(1_280, 720),
      complexityTier: LADDER_COMPLEXITY_TIERS.MEDIUM,
    });

    assert.deepEqual(plan.selectedRungIds, ['240p', '360p', '480p', '720p']);
    assert.deepEqual(plan.skippedRungIds, ['1080p', '2160p']);
    assert.equal(plan.renditions[3]?.height, 720);
    assert.equal(plan.renditions[3]?.videoBitrateKbps, 2_800);
  });

  it('scales bitrates by complexity tier and uses hevc for 4K/HDR', () => {
    const highPlan = buildPerTitleLadder({
      probeResult: makeProbe(3_840, 2_160),
      complexityTier: LADDER_COMPLEXITY_TIERS.HIGH,
      isHdr: true,
    });

    assert.equal(highPlan.complexityMultiplier, 1.25);
    assert.equal(highPlan.renditions.length, 6);
    assert.equal(highPlan.renditions[0]?.videoCodec, 'hevc');
    assert.equal(highPlan.renditions[5]?.videoBitrateKbps, 15_000);
  });

  it('clamps explicit complexityScore and preserves even dimensions', () => {
    const plan = buildPerTitleLadder({
      probeResult: makeProbe(1_920, 800),
      complexityScore: 5.0,
    });

    assert.equal(plan.complexityMultiplier, 2.0);
    for (const r of plan.renditions) {
      assert.equal(r.width % 2, 0);
      assert.equal(r.height % 2, 0);
    }
  });

  it('throws NO_ELIGIBLE_RUNGS when no video stream exists', () => {
    assert.throws(
      () => buildPerTitleLadder({ probeResult: makeProbe(1_920, 1_080, false) }),
      (err: unknown) =>
        err instanceof IngestTranscodeError && err.code === TRANSCODE_ERROR_CODES.NO_ELIGIBLE_RUNGS,
    );
  });
});
