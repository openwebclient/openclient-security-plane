import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildTranscodeIngestError,
  INGEST_TRANSCODE_SCHEMA_VERSION,
  IngestTranscodeError,
  TRANSCODE_ERROR_CODES,
} from '../index.ts';

describe('IngestTranscodeError', () => {
  it('maps error codes to deterministic HTTP status codes and defaults', () => {
    const err = new IngestTranscodeError({
      code: TRANSCODE_ERROR_CODES.DRM_CONFIG_INVALID,
      message: 'Invalid DRM',
      stage: 'package',
    });

    assert.equal(err.name, 'IngestTranscodeError');
    assert.equal(err.statusCode, 422);
    assert.equal(err.stage, 'package');
    assert.equal(err.retryable, false);
    assert.equal(err.ingestError, undefined);
  });

  it('builds schema-valid IngestError envelopes', () => {
    const ingestError = buildTranscodeIngestError({
      errorId: 'err-1',
      code: TRANSCODE_ERROR_CODES.PERSISTENCE_FAILED,
      message: 'Dynamo write failed',
      occurredAt: '2026-01-01T00:00:00.000Z',
      assetId: 'asset-1',
      jobId: 'job-1',
      correlationId: 'corr-1',
      retryable: true,
    });

    assert.equal(ingestError.schemaVersion, INGEST_TRANSCODE_SCHEMA_VERSION);
    assert.equal(ingestError.stage, 'transcode');
    assert.equal(ingestError.retryable, true);
    assert.equal(ingestError.jobId, 'job-1');

    const wrapped = new IngestTranscodeError({
      code: TRANSCODE_ERROR_CODES.PERSISTENCE_FAILED,
      message: 'Dynamo write failed',
      retryable: true,
      ingestError,
    });
    assert.equal(wrapped.statusCode, 500);
    assert.deepEqual(wrapped.ingestError, ingestError);
  });
});
