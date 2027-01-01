import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildTrickplayIngestError,
  IngestTrickplaySubtitlesError,
  TRICKPLAY_SUBTITLE_ERROR_CODES,
} from '../index.ts';

describe('IngestTrickplaySubtitlesError', () => {
  it('maps error codes to deterministic HTTP status codes', () => {
    const invalid = new IngestTrickplaySubtitlesError({
      code: TRICKPLAY_SUBTITLE_ERROR_CODES.INVALID_INPUT,
      message: 'Bad input',
    });
    assert.equal(invalid.statusCode, 400);
    assert.equal(invalid.retryable, false);
    assert.equal(invalid.stage, 'package');

    const malformed = new IngestTrickplaySubtitlesError({
      code: TRICKPLAY_SUBTITLE_ERROR_CODES.MALFORMED_SUBTITLE,
      message: 'Malformed subtitle',
    });
    assert.equal(malformed.statusCode, 422);

    const persist = new IngestTrickplaySubtitlesError({
      code: TRICKPLAY_SUBTITLE_ERROR_CODES.PERSISTENCE_FAILED,
      message: 'Dynamo down',
      retryable: true,
    });
    assert.equal(persist.statusCode, 500);
    assert.equal(persist.retryable, true);
  });

  it('builds schema-valid IngestError envelopes', () => {
    const envelope = buildTrickplayIngestError({
      errorId: 'tperr-1',
      code: TRICKPLAY_SUBTITLE_ERROR_CODES.PERSISTENCE_FAILED,
      message: 'Write failed',
      occurredAt: '2026-01-01T00:00:00.000Z',
      assetId: 'asset-1',
      jobId: 'tpjob-1',
      correlationId: 'corr-1',
      retryable: true,
    });
    assert.equal(envelope.schemaVersion, '1.0.0');
    assert.equal(envelope.stage, 'package');
    assert.equal(envelope.assetId, 'asset-1');
    assert.equal(envelope.jobId, 'tpjob-1');
    assert.equal(envelope.correlationId, 'corr-1');
  });
});
