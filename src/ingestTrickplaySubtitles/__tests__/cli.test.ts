import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  runIngestTrickplaySubtitlesCli,
  TRICKPLAY_SUBTITLE_ERROR_CODES,
} from '../index.ts';

const VALID_STDIN = JSON.stringify({
  tenantId: 'tenant-cli',
  assetId: 'asset-cli',
  probeResult: {
    schemaVersion: '1.0.0',
    assetId: 'asset-cli',
    probeId: 'probe-cli',
    containerFormat: 'mp4',
    durationMs: 20_000,
    fileSizeBytes: 4_000_000,
    streams: [{ index: 0, kind: 'video', codec: 'h264', width: 1_280, height: 720 }],
    probedAt: '2026-01-01T00:00:00.000Z',
  },
  subtitles: [
    {
      sourceFormat: 'srt',
      language: 'eng',
      rawContent: '1\n00:00:00,500 --> 00:00:02,000\nCLI line\n',
    },
  ],
});

describe('runIngestTrickplaySubtitlesCli', () => {
  it('prints usage with --help and exits 0', async () => {
    const res = await runIngestTrickplaySubtitlesCli(['--help']);
    assert.equal(res.exitCode, 0);
    assert.match(res.stdout, /Usage: ingest-trickplay-subtitles/);
  });

  it('executes trickplay + subtitle pipeline from stdin JSON', async () => {
    const res = await runIngestTrickplaySubtitlesCli(
      ['--mode', 'ci', '--output-format', 'both'],
      VALID_STDIN,
    );
    assert.equal(res.exitCode, 0);
    const parsed = JSON.parse(res.stdout) as {
      trickplay: { frameCount: number };
      subtitles: Array<{ bcp47Tag: string }>;
    };
    assert.equal(parsed.trickplay.frameCount, 2);
    assert.equal(parsed.subtitles[0]?.bcp47Tag, 'en');
  });

  it('returns non-zero exit code and typed error JSON on invalid flags or empty input', async () => {
    const badMode = await runIngestTrickplaySubtitlesCli(['--mode', 'invalid'], VALID_STDIN);
    assert.equal(badMode.exitCode, 1);
    assert.match(badMode.stderr, new RegExp(TRICKPLAY_SUBTITLE_ERROR_CODES.INVALID_INPUT));

    const badFormat = await runIngestTrickplaySubtitlesCli(['--output-format', 'gif'], VALID_STDIN);
    assert.equal(badFormat.exitCode, 1);
    assert.match(badFormat.stderr, new RegExp(TRICKPLAY_SUBTITLE_ERROR_CODES.TRICKPLAY_CONFIG_INVALID));

    const empty = await runIngestTrickplaySubtitlesCli([], '   ');
    assert.equal(empty.exitCode, 1);
  });
});
