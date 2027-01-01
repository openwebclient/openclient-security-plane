import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isSubtitleSourceFormat,
  isTrickplayMode,
  isTrickplayOutputFormat,
  isTrickplaySubtitlesInput,
  TRICKPLAY_SUBTITLES_AUDIT_SCHEMA,
  TRICKPLAY_SUBTITLES_INPUT_SCHEMA,
} from '../index.ts';

describe('trickplay & subtitles guards and schemas', () => {
  it('validates mode, subtitle format, output format, and input payload', () => {
    assert.equal(isTrickplayMode('ci'), true);
    assert.equal(isTrickplayMode('staging'), false);
    assert.equal(isSubtitleSourceFormat('ass'), true);
    assert.equal(isSubtitleSourceFormat('ttml'), false);
    assert.equal(isTrickplayOutputFormat('both'), true);
    assert.equal(isTrickplayOutputFormat('png'), false);

    assert.equal(
      isTrickplaySubtitlesInput({
        tenantId: 't1',
        assetId: 'a1',
        probeResult: {
          schemaVersion: '1.0.0',
          assetId: 'a1',
          probeId: 'p1',
          containerFormat: 'mp4',
          durationMs: 1_000,
          fileSizeBytes: 1_000,
          streams: [],
          probedAt: '2026-01-01T00:00:00.000Z',
        },
      }),
      true,
    );

    assert.equal(isTrickplaySubtitlesInput({ tenantId: '', assetId: 'a1' }), false);
  });

  it('exposes frozen JSON Schemas for input and audit records', () => {
    assert.equal(Object.isFrozen(TRICKPLAY_SUBTITLES_INPUT_SCHEMA), true);
    assert.equal(Object.isFrozen(TRICKPLAY_SUBTITLES_AUDIT_SCHEMA), true);
    assert.equal(TRICKPLAY_SUBTITLES_INPUT_SCHEMA.title, 'TrickplaySubtitlesInput');
    assert.equal(TRICKPLAY_SUBTITLES_AUDIT_SCHEMA.title, 'TrickplaySubtitlesAuditRecord');
  });
});
