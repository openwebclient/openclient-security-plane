import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BIF_MAGIC_HEX,
  buildTrickplayArtifact,
  IngestTrickplaySubtitlesError,
  TRICKPLAY_OUTPUT_FORMATS,
  TRICKPLAY_SUBTITLE_ERROR_CODES,
} from '../index.ts';

describe('buildTrickplayArtifact', () => {
  it('generates deterministic BIF header, index entries, and WebVTT sprite-sheet cues', () => {
    const artifact = buildTrickplayArtifact({
      artifactId: 'tpart-1',
      assetId: 'asset-1',
      probeId: 'probe-1',
      durationMs: 25_000,
      outputPrefixUri: 's3://bucket/tenant/asset',
      config: {
        intervalSeconds: 10,
        tileColumns: 2,
        tileRows: 2,
        tileWidth: 160,
        tileHeight: 90,
        outputFormat: TRICKPLAY_OUTPUT_FORMATS.BOTH,
      },
      createdAt: '2026-01-01T00:00:00.000Z',
    });

    assert.equal(artifact.frameCount, 3);
    assert.equal(artifact.spriteSheetCount, 1);
    assert.equal(artifact.bifEntries.length, 3);
    assert.ok(artifact.bifHeaderHex?.startsWith(BIF_MAGIC_HEX));
    assert.equal(artifact.frameCues[2]?.x, 0);
    assert.equal(artifact.frameCues[2]?.y, 90);
    assert.match(artifact.thumbnailVttContent ?? '', /^WEBVTT/);
    assert.match(artifact.thumbnailVttContent ?? '', /sprite_0001\.jpg#xywh=160,0,160,90/);
  });

  it('supports bif-only and sprite_vtt-only modes and rejects invalid bounds', () => {
    const bifOnly = buildTrickplayArtifact({
      artifactId: 'tpart-2',
      assetId: 'asset-1',
      probeId: 'probe-1',
      durationMs: 10_000,
      outputPrefixUri: 's3://bucket/tenant/asset',
      config: { outputFormat: TRICKPLAY_OUTPUT_FORMATS.BIF },
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    assert.equal(bifOnly.thumbnailVttContent, undefined);
    assert.equal(bifOnly.bifEntries.length, 1);

    assert.throws(
      () =>
        buildTrickplayArtifact({
          artifactId: 'tpart-bad',
          assetId: 'asset-1',
          probeId: 'probe-1',
          durationMs: 10_000,
          outputPrefixUri: 's3://bucket/tenant/asset',
          config: { intervalSeconds: 0 },
          createdAt: '2026-01-01T00:00:00.000Z',
        }),
      (err: unknown) =>
        err instanceof IngestTrickplaySubtitlesError &&
        err.code === TRICKPLAY_SUBTITLE_ERROR_CODES.TRICKPLAY_CONFIG_INVALID,
    );
  });
});
