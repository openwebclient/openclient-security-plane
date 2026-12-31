import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INGEST_PROBE_ERROR_CODES } from '#contracts/index';
import { parseFfprobeOutput } from '../ffprobeParser.ts';
import { resolveIngestProbePolicy, validateProbeAgainstPolicy } from '../policyValidator.ts';

describe('policyValidator', () => {
  const validFfprobe = {
    format: { format_name: 'mp4', duration: '60', size: '10485760', bit_rate: '1398101' },
    streams: [
      { index: 0, codec_type: 'video', codec_name: 'h264', width: 1920, height: 1080, avg_frame_rate: '30/1' },
      { index: 1, codec_type: 'audio', codec_name: 'aac', channels: 2, tags: { language: 'eng' } },
      { index: 2, codec_type: 'subtitle', codec_name: 'webvtt', tags: { language: 'eng' } },
    ],
  };

  it('passes valid media matching default and custom subtitle coverage policies', () => {
    const extraction = parseFfprobeOutput(validFfprobe, 'asset-1', '2026-01-01T00:00:00.000Z', {
      integratedLufs: -16,
      truePeakDbtp: -1.5,
    });
    const policy = resolveIngestProbePolicy({
      requireSubtitleStream: true,
      requiredSubtitleLanguages: ['eng'],
    });
    assert.deepEqual(validateProbeAgainstPolicy(extraction, policy), []);
  });

  it('reports deterministic violations for unsupported container, codec, bitrate, loudness, and missing captions', () => {
    const badFfprobe = {
      format: { format_name: 'avi', duration: '0.5', size: '1000', bit_rate: '90000000' },
      streams: [
        { index: 0, codec_type: 'video', codec_name: 'mpeg2video', width: 720, height: 480 },
      ],
    };
    const extraction = parseFfprobeOutput(badFfprobe, 'asset-bad', '2026-01-01T00:00:00.000Z', {
      integratedLufs: -5,
      truePeakDbtp: 0.5,
    });
    const policy = resolveIngestProbePolicy({
      requireSubtitleStream: true,
      requiredSubtitleLanguages: ['eng'],
    });

    const violations = validateProbeAgainstPolicy(extraction, policy);
    const rules = violations.map((v) => v.rule);
    assert.ok(rules.includes('container.allowed'));
    assert.ok(rules.includes('codec.video.allowed'));
    assert.ok(rules.includes('streams.audio.required'));
    assert.ok(rules.includes('streams.subtitle.required'));
    assert.ok(rules.includes('subtitles.language.coverage'));
    assert.ok(rules.includes('bitrate.max'));
    assert.ok(rules.includes('duration.bounds'));
    assert.ok(rules.includes('loudness.integratedLufs'));
    assert.ok(rules.includes('loudness.truePeakDbtp'));
    assert.ok(violations.some((v) => v.code === INGEST_PROBE_ERROR_CODES.UNSUPPORTED_CONTAINER));
    assert.ok(violations.some((v) => v.code === INGEST_PROBE_ERROR_CODES.UNSUPPORTED_CODEC));
  });
});
