import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MediaStreamInfo } from '#contracts/index';
import {
  planAudioTracks,
  planSubtitleTracks,
  SUBTITLE_TARGET_FORMATS,
} from '../index.ts';

describe('audioSubtitlePlanner', () => {
  const streams: readonly MediaStreamInfo[] = [
    { index: 2, kind: 'audio', codec: 'eac3', channels: 6, language: 'EN' },
    { index: 1, kind: 'audio', codec: 'aac', channels: 2 },
    { index: 4, kind: 'subtitle', codec: 'subrip', language: 'es' },
    { index: 3, kind: 'subtitle', codec: 'webvtt', language: 'en' },
  ];

  it('plans deterministic stereo AAC and 5.1 EC-3 audio tracks sorted by index', () => {
    const audio = planAudioTracks(streams);

    assert.equal(audio.length, 3);
    assert.equal(audio[0]?.trackId, 'audio-1-aac-stereo-und');
    assert.equal(audio[1]?.trackId, 'audio-2-aac-stereo-en');
    assert.equal(audio[2]?.trackId, 'audio-2-eac3-surround-en');
    assert.equal(audio[2]?.bitrateKbps, 384);
  });

  it('plans subtitle conversion and flags conversionRequired accurately', () => {
    const subs = planSubtitleTracks(streams, SUBTITLE_TARGET_FORMATS.WEBVTT);

    assert.equal(subs.length, 2);
    assert.equal(subs[0]?.trackId, 'sub-3-webvtt-en');
    assert.equal(subs[0]?.conversionRequired, false);
    assert.equal(subs[1]?.trackId, 'sub-4-webvtt-es');
    assert.equal(subs[1]?.conversionRequired, true);
  });
});
