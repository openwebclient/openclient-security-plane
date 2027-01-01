import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  IngestTrickplaySubtitlesError,
  normalizeSubtitleTracks,
  SUBTITLE_SOURCE_FORMATS,
  TRICKPLAY_SUBTITLE_ERROR_CODES,
} from '../index.ts';

describe('normalizeSubtitleTracks', () => {
  it('normalizes SRT, ASS, and WebVTT tracks with BCP-47 language tags', () => {
    const srt = '1\n00:00:01,500 --> 00:00:04,000\nHello world!\n\n2\n00:00:05,000 --> 00:00:07,250\nSecond line\n';
    const ass = '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:02.50,0:00:05.00,Default,,0,0,0,,{\\i1}Hola{\\i0}\\Nmundo\n';
    const vtt = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nBonjour\n';

    const tracks = normalizeSubtitleTracks(
      [
        { sourceFormat: SUBTITLE_SOURCE_FORMATS.SRT, language: 'eng', rawContent: srt, sdh: true },
        { sourceFormat: SUBTITLE_SOURCE_FORMATS.ASS, language: 'spa', rawContent: ass, forced: true },
        { sourceFormat: SUBTITLE_SOURCE_FORMATS.WEBVTT, language: 'fr-FR', rawContent: vtt },
      ],
      's3://bucket/tenant/asset',
    );

    assert.equal(tracks.length, 3);
    assert.equal(tracks[0]?.bcp47Tag, 'en');
    assert.equal(tracks[0]?.conversionRequired, true);
    assert.equal(tracks[0]?.sdh, true);
    assert.match(tracks[0]?.vttContent ?? '', /^WEBVTT\nKind: captions\nLanguage: en/);
    assert.match(tracks[0]?.vttContent ?? '', /00:00:01\.500 --> 00:00:04\.000/);

    assert.equal(tracks[1]?.bcp47Tag, 'es');
    assert.equal(tracks[1]?.forced, true);
    assert.match(tracks[1]?.vttContent ?? '', /00:00:02\.500 --> 00:00:05\.000\nHola\nmundo/);

    assert.equal(tracks[2]?.bcp47Tag, 'fr-FR');
    assert.equal(tracks[2]?.conversionRequired, false);
  });

  it('fails closed on empty content, missing WEBVTT header, or zero valid cues', () => {
    assert.throws(
      () => normalizeSubtitleTracks([{ sourceFormat: 'srt', rawContent: '' }], 's3://b/t/a'),
      (err: unknown) =>
        err instanceof IngestTrickplaySubtitlesError &&
        err.code === TRICKPLAY_SUBTITLE_ERROR_CODES.MALFORMED_SUBTITLE,
    );
    assert.throws(
      () => normalizeSubtitleTracks([{ sourceFormat: 'webvtt', rawContent: 'NOT_VTT\n00:00:01.000 --> 00:00:02.000\nhi' }], 's3://b/t/a'),
      (err: unknown) =>
        err instanceof IngestTrickplaySubtitlesError &&
        err.code === TRICKPLAY_SUBTITLE_ERROR_CODES.MALFORMED_SUBTITLE,
    );
    assert.throws(
      () => normalizeSubtitleTracks([{ sourceFormat: 'srt', rawContent: 'garbage without timings' }], 's3://b/t/a'),
      (err: unknown) =>
        err instanceof IngestTrickplaySubtitlesError &&
        err.code === TRICKPLAY_SUBTITLE_ERROR_CODES.MALFORMED_SUBTITLE,
    );
  });
});
