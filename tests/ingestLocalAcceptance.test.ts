import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  INGEST_ACCEPTANCE_SCHEMA_VERSION,
  isIngestAcceptanceReport,
} from '#contracts/index';
import {
  runIngestLocalAcceptance,
  serializeIngestAcceptanceReport,
} from '#src/index';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('Local Ingestion Acceptance Integration (#62)', () => {
  it('ships Docker Compose stack and passes golden, idempotency, DLQ, and <3x realtime checks', () => {
    const composePath = path.join(ROOT, 'infra', 'ingest-local', 'docker-compose.yml');
    const composeYaml = fs.readFileSync(composePath, 'utf8');
    assert.ok(composeYaml.includes('minio:'));
    assert.ok(composeYaml.includes('localstack:'));
    assert.ok(composeYaml.includes('ffmpeg-worker:'));
    assert.ok(composeYaml.includes('ingest-jobs-dlq'));

    const report = runIngestLocalAcceptance();
    assert.equal(report.schemaVersion, INGEST_ACCEPTANCE_SCHEMA_VERSION);
    assert.equal(isIngestAcceptanceReport(report), true);
    assert.equal(report.passed, true);
    assert.equal(report.goldenComparison.passed, true);
    assert.equal(report.idempotency.passed, true);
    assert.equal(report.dlqRecovery.length, 5);
    assert.ok(report.dlqRecovery.every((stage) => stage.recovered && stage.finalStatus === 'completed'));
    assert.equal(report.performance.assetDurationMs, 600_000);
    assert.ok(report.performance.realtimeMultiplier < 3);
    assert.ok(serializeIngestAcceptanceReport(report).includes('"fixture-1080p-10min"'));
  });
});
