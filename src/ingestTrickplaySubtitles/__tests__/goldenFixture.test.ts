import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BIF_MAGIC_HEX,
  buildTrickplaySubtitlesPlan,
  SUBTITLE_SOURCE_FORMATS,
  TRICKPLAY_MODES,
  TRICKPLAY_OUTPUT_FORMATS,
  type TrickplaySubtitlesInput,
} from '../index.ts';

describe('trickplay & subtitles golden fixture determinism', () => {
  const goldenInput: TrickplaySubtitlesInput = {
    tenantId: 'tenant-golden',
    assetId: 'asset-golden-tp-001',
    mode: TRICKPLAY_MODES.PROD,
    trickplay: {
      intervalSeconds: 10,
      tileColumns: 5,
      tileRows: 5,
      tileWidth: 320,
      tileHeight: 180,
      outputFormat: TRICKPLAY_OUTPUT_FORMATS.BOTH,
    },
    probeResult: {
      schemaVersion: '1.0.0',
      assetId: 'asset-golden-tp-001',
      probeId: 'probe-golden-tp-001',
      containerFormat: 'mp4',
      durationMs: 30_000,
      fileSizeBytes: 25_000_000,
      streams: [{ index: 0, kind: 'video', codec: 'h264', width: 1_920, height: 1_080, frameRate: 24 }],
      probedAt: '2026-01-01T00:00:00.000Z',
    },
    subtitles: [
      {
        sourceFormat: SUBTITLE_SOURCE_FORMATS.ASS,
        language: 'jpn',
        rawContent: '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.00,0:00:03.50,Default,,0,0,0,,{\\b1}Konnichiwa{\\b0}\n',
      },
    ],
  };

  it('produces bit-for-bit identical BIF headers, thumbnail VTT, and normalized VTT across runs', () => {
    const first = buildTrickplaySubtitlesPlan(
      goldenInput,
      goldenInput.tenantId,
      goldenInput.assetId,
      '2026-01-01T00:00:00.000Z',
    );
    const second = buildTrickplaySubtitlesPlan(
      goldenInput,
      goldenInput.tenantId,
      goldenInput.assetId,
      '2026-01-01T00:00:00.000Z',
    );

    assert.deepEqual(first, second);
    assert.ok(first.trickplay.bifHeaderHex?.startsWith(BIF_MAGIC_HEX));
    assert.match(first.trickplay.thumbnailVttContent ?? '', /^WEBVTT\n\n00:00:00\.000 --> 00:00:10\.000/);
    assert.deepEqual(first.auditRecord.languageTags, ['ja']);
    assert.match(first.subtitles[0]?.vttContent ?? '', /Language: ja/);
  });
});
