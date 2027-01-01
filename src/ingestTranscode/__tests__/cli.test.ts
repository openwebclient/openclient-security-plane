import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runIngestTranscodeCli, TRANSCODE_ERROR_CODES } from '../index.ts';

const VALID_STDIN = JSON.stringify({
  tenantId: 'tenant-cli',
  assetId: 'asset-cli',
  probeResult: {
    schemaVersion: '1.0.0',
    assetId: 'asset-cli',
    probeId: 'probe-cli',
    containerFormat: 'mp4',
    durationMs: 45_000,
    fileSizeBytes: 8_000_000,
    streams: [
      { index: 0, kind: 'video', codec: 'h264', width: 1_280, height: 720, frameRate: 24 },
      { index: 1, kind: 'audio', codec: 'aac', channels: 2, language: 'en' },
    ],
    probedAt: '2026-01-01T00:00:00.000Z',
  },
});

describe('runIngestTranscodeCli', () => {
  it('prints usage with --help and exits 0', async () => {
    const res = await runIngestTranscodeCli(['--help']);
    assert.equal(res.exitCode, 0);
    assert.match(res.stdout, /Usage: ingest-transcode-package/);
  });

  it('executes fan-out from stdin JSON and returns deterministic result', async () => {
    const res = await runIngestTranscodeCli(['--mode', 'ci', '--format', 'cmaf'], VALID_STDIN);
    assert.equal(res.exitCode, 0);
    const parsed = JSON.parse(res.stdout) as { job: { status: string }; auditDecision: { selectedRungIds: string[] } };
    assert.equal(parsed.job.status, 'queued');
    assert.deepEqual(parsed.auditDecision.selectedRungIds, ['240p', '360p', '480p', '720p']);
  });

  it('returns non-zero exit code and typed error JSON on invalid arguments or empty input', async () => {
    const badMode = await runIngestTranscodeCli(['--mode', 'bogus'], VALID_STDIN);
    assert.equal(badMode.exitCode, 1);
    assert.match(badMode.stderr, new RegExp(TRANSCODE_ERROR_CODES.INVALID_INPUT));

    const badFormat = await runIngestTranscodeCli(['--format', 'avi'], VALID_STDIN);
    assert.equal(badFormat.exitCode, 1);
    assert.match(badFormat.stderr, new RegExp(TRANSCODE_ERROR_CODES.UNSUPPORTED_FORMAT));

    const empty = await runIngestTranscodeCli([], '   ');
    assert.equal(empty.exitCode, 1);
  });
});
