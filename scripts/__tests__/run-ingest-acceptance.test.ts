import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { IngestAcceptanceError } from '#src/index';
import {
  executeIngestAcceptanceCli,
  parseIngestAcceptanceCliArgs,
} from '../run-ingest-acceptance.ts';

describe('run-ingest-acceptance CLI (#62)', () => {
  it('parses CLI flags and rejects invalid arguments', () => {
    const parsed = parseIngestAcceptanceCliArgs([
      '--format', 'csv',
      '--out', '/tmp/report.csv',
      '--max-realtime', '2.5',
      '--inject-unrecovered-stage', 'transcode',
    ]);
    assert.equal(parsed.format, 'csv');
    assert.equal(parsed.outPath, '/tmp/report.csv');
    assert.equal(parsed.maxRealtimeMultiplier, 2.5);
    assert.equal(parsed.unrecoveredFailureStage, 'transcode');

    assert.throws(
      () => parseIngestAcceptanceCliArgs(['--max-realtime', '0']),
      (err: unknown) => err instanceof IngestAcceptanceError,
    );
    assert.throws(
      () => parseIngestAcceptanceCliArgs(['--inject-unrecovered-stage', 'bogus']),
      (err: unknown) => err instanceof IngestAcceptanceError,
    );
  });

  it('writes deterministic CSV output atomically and reports failure when stage is unrecovered', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ingest-cli-test-'));
    const outPath = path.join(tmpDir, 'report.csv');
    try {
      const ok = executeIngestAcceptanceCli({ format: 'csv', outPath });
      assert.equal(ok.passed, true);
      assert.equal(fs.existsSync(outPath), true);
      assert.ok(fs.readFileSync(outPath, 'utf8').includes('golden-manifest'));

      const fail = executeIngestAcceptanceCli({
        format: 'json',
        unrecoveredFailureStage: 'publish',
      });
      assert.equal(fail.passed, false);
      assert.ok(fail.rendered.includes('"passed": false'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
