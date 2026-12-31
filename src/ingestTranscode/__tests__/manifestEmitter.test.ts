import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildManifestVariants,
  buildPublishedManifest,
  emitDashMpdXml,
  emitHlsMasterPlaylist,
} from '../index.ts';

describe('manifestEmitter', () => {
  const variants = buildManifestVariants('s3://bucket/asset-1/', [
    {
      renditionId: '720p-h264',
      videoCodec: 'h264',
      audioCodec: 'aac',
      width: 1_280,
      height: 720,
      videoBitrateKbps: 2_800,
      audioBitrateKbps: 128,
    },
  ]);

  it('emits valid HLS Master Playlist with audio and subtitle media groups', () => {
    const hls = emitHlsMasterPlaylist(
      variants,
      [{ trackId: 'audio-1-aac-stereo-en', sourceIndex: 1, codec: 'aac', channels: 2, bitrateKbps: 128, language: 'en' }],
      [{ trackId: 'sub-2-webvtt-en', sourceIndex: 2, sourceCodec: 'srt', targetFormat: 'webvtt', language: 'en', conversionRequired: true }],
    );

    assert.match(hls, /^#EXTM3U/m);
    assert.match(hls, /#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio"/);
    assert.match(hls, /#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs"/);
    assert.match(hls, /BANDWIDTH=2928000,CODECS="avc1\.640028,mp4a\.40\.2",RESOLUTION=1280x720/);
  });

  it('emits DASH MPD XML with ContentProtection when DRM is enabled', () => {
    const mpd = emitDashMpdXml({
      durationMs: 90_000,
      segmentDurationSeconds: 6,
      variants,
      drm: { enabled: true, systems: ['clearkey'] },
      keyId: 'clearkey-ci-default-kid',
    });

    assert.match(mpd, /mediaPresentationDuration="PT90S"/);
    assert.match(mpd, /cenc:default_KID="clearkey-ci-default-kid"/);
    assert.match(mpd, /<Representation id="720p-h264"/);
  });

  it('builds PublishedManifest with format-appropriate master URI', () => {
    const dashManifest = buildPublishedManifest({
      manifestId: 'man-1',
      assetId: 'asset-1',
      jobId: 'job-1',
      profileId: 'prof-1',
      format: 'dash',
      outputPrefixUri: 's3://bucket/asset-1',
      variants,
      publishedAt: '2026-01-01T00:00:00.000Z',
    });
    assert.equal(dashManifest.masterManifestUri, 's3://bucket/asset-1/manifest.mpd');

    const cmafManifest = buildPublishedManifest({
      manifestId: 'man-2',
      assetId: 'asset-1',
      jobId: 'job-1',
      profileId: 'prof-1',
      format: 'cmaf',
      outputPrefixUri: 's3://bucket/asset-1',
      variants,
      publishedAt: '2026-01-01T00:00:00.000Z',
    });
    assert.equal(cmafManifest.masterManifestUri, 's3://bucket/asset-1/master.m3u8');
  });
});
