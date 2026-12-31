import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INGEST_PROBE_ERROR_CODES } from '#contracts/index';
import { buildProbeIngestError, IngestProbeError } from '../IngestProbeError.ts';

describe('IngestProbeError', () => {
  it('maps canonical error codes to expected HTTP status codes', () => {
    const err = new IngestProbeError({
      code: INGEST_PROBE_ERROR_CODES.UNSUPPORTED_CONTAINER,
      message: 'Container avi is not supported.',
    });
    assert.equal(err.name, 'IngestProbeError');
    assert.equal(err.statusCode, 415);
    assert.equal(err.stage, 'probe');
    assert.equal(err.retryable, false);

    const policyErr = new IngestProbeError({
      code: INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION,
      message: 'Bitrate exceeded.',
      stage: 'validation',
    });
    assert.equal(policyErr.statusCode, 422);
    assert.equal(policyErr.stage, 'validation');
  });

  it('builds a schema-valid IngestError envelope', () => {
    const ingestError = buildProbeIngestError({
      errorId: 'err-123',
      code: INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION,
      message: 'Missing audio stream',
      occurredAt: '2026-01-01T00:00:00.000Z',
      assetId: 'asset-1',
      correlationId: 'corr-1',
    });
    assert.equal(ingestError.schemaVersion, '1.0.0');
    assert.equal(ingestError.stage, 'probe');
    assert.equal(ingestError.code, INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION);
    assert.equal(ingestError.assetId, 'asset-1');
    assert.equal(ingestError.correlationId, 'corr-1');
  });
});
