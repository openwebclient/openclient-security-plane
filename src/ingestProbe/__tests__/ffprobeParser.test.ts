import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INGEST_PROBE_ERROR_CODES, PROBE_RESULT_SCHEMA, validateAgainstSchema } from '#contracts/index';
import { IngestProbeError } from '../IngestProbeError.ts';
import { parseFfprobeOutput } from '../ffprobeParser.ts';

describe('parseFfprobeOutput', () => {
  it('parses golden ffprobe JSON into deterministic schema-valid ProbeResult and HDR metadata', () => {
    const raw = {
      format: {
        format_name: 'mov,mp4,m4a,3gp,3g2,mj2',
        duration: '120.5',
        size: '20971520',
        bit_rate: '1392300',
      },
      streams: [
        { index: 2, codec_type: 'subtitle', codec_name: 'webvtt', tags: { language: 'ENG' } },
        {
          index: 0,
          codec_type: 'video',
          codec_name: 'HEVC',
          bit_rate: '1200000',
          width: 3840,
          height: 2160,
          avg_frame_rate: '24000/1001',
          color_transfer: 'smpte2084',
          color_primaries: 'bt2020',
          color_space: 'bt2020nc',
        },
        { index: 1, codec_type: 'audio', codec_name: 'aac', bit_rate: '192000', channels: 2, tags: { language: 'en' } },
      ],
    };

    const parsed = parseFfprobeOutput(raw, 'asset-golden-1', '2026-01-01T00:00:00.000Z', {
      integratedLufs: -16,
      truePeakDbtp: -1.5,
    });

    assert.equal(parsed.probeResult.containerFormat, 'mp4');
    assert.equal(parsed.probeResult.durationMs, 120_500);
    assert.equal(parsed.probeResult.fileSizeBytes, 20_971_520);
    assert.deepEqual(
      parsed.probeResult.streams.map((s) => s.index),
      [0, 1, 2],
    );
    assert.equal(parsed.probeResult.streams[0]?.codec, 'hevc');
    assert.equal(parsed.probeResult.streams[0]?.frameRate, 23.976);
    assert.equal(parsed.probeResult.streams[2]?.language, 'eng');
    assert.equal(parsed.hdr.isHdr, true);
    assert.equal(parsed.hdr.transfer, 'smpte2084');
    assert.deepEqual(validateAgainstSchema(parsed.probeResult, PROBE_RESULT_SCHEMA), []);
  });

  it('rejects malformed ffprobe output and corrupt media dimensions or duration', () => {
    assert.throws(
      () => parseFfprobeOutput({ bad: true }, 'asset-1', '2026-01-01T00:00:00.000Z'),
      (err: unknown) => err instanceof IngestProbeError && err.code === INGEST_PROBE_ERROR_CODES.MALFORMED_FFPROBE,
    );

    assert.throws(
      () =>
        parseFfprobeOutput(
          {
            format: { format_name: 'mp4', duration: '0', size: '1000' },
            streams: [{ index: 0, codec_type: 'video', codec_name: 'h264', width: 1920, height: 1080 }],
          },
          'asset-1',
          '2026-01-01T00:00:00.000Z',
        ),
      (err: unknown) => err instanceof IngestProbeError && err.code === INGEST_PROBE_ERROR_CODES.CORRUPT_MEDIA,
    );

    assert.throws(
      () =>
        parseFfprobeOutput(
          {
            format: { format_name: 'mp4', duration: '10', size: '1000' },
            streams: [{ index: 0, codec_type: 'video', codec_name: 'h264', width: 0, height: 1080 }],
          },
          'asset-1',
          '2026-01-01T00:00:00.000Z',
        ),
      (err: unknown) => err instanceof IngestProbeError && err.code === INGEST_PROBE_ERROR_CODES.CORRUPT_MEDIA,
    );
  });
});
