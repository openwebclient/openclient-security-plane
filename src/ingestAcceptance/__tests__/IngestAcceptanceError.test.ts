import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INGEST_ACCEPTANCE_ERROR_CODES } from '#contracts/index';
import {
  INGEST_ACCEPTANCE_ERROR_REGISTRY,
  IngestAcceptanceError,
} from '../IngestAcceptanceError.ts';

describe('IngestAcceptanceError', () => {
  it('derives statusCode and defaultMessage from INGEST_ACCEPTANCE_ERROR_REGISTRY', () => {
    for (const code of Object.values(INGEST_ACCEPTANCE_ERROR_CODES)) {
      const descriptor = INGEST_ACCEPTANCE_ERROR_REGISTRY[code];
      const err = new IngestAcceptanceError({ code });
      assert.equal(err.name, 'IngestAcceptanceError');
      assert.equal(err.code, code);
      assert.equal(err.statusCode, descriptor.httpStatus);
      assert.equal(err.message, descriptor.defaultMessage);
      assert.equal(err.stage, 'validation');
      assert.equal(err.retryable, false);
      assert.deepEqual(err.issues, []);
    }
  });

  it('preserves explicit message, stage, retryable, and issues overrides', () => {
    const err = new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.DLQ_RECOVERY_FAILED,
      message: 'Custom DLQ failure',
      stage: 'transcode',
      retryable: true,
      issues: [{ path: 'dlq', message: 'Timed out' }],
    });

    assert.equal(err.statusCode, 500);
    assert.equal(err.message, 'Custom DLQ failure');
    assert.equal(err.stage, 'transcode');
    assert.equal(err.retryable, true);
    assert.deepEqual(err.issues, [{ path: 'dlq', message: 'Timed out' }]);
  });
});
