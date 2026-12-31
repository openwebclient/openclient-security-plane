import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INGEST_INTAKE_ERROR_CODES } from '#contracts/index';
import { IngestIntakeError } from '../IngestIntakeError.ts';

describe('IngestIntakeError', () => {
  it('maps canonical error codes to deterministic HTTP status codes', () => {
    const cases = [
      { code: INGEST_INTAKE_ERROR_CODES.INVALID_INPUT, status: 400 },
      { code: INGEST_INTAKE_ERROR_CODES.INVALID_CHECKSUM, status: 400 },
      { code: INGEST_INTAKE_ERROR_CODES.ASSET_NOT_FOUND, status: 404 },
      { code: INGEST_INTAKE_ERROR_CODES.IDEMPOTENCY_CONFLICT, status: 409 },
      { code: INGEST_INTAKE_ERROR_CODES.IMMUTABLE_KEY_VIOLATION, status: 409 },
      { code: INGEST_INTAKE_ERROR_CODES.PRESIGN_EXPIRED, status: 410 },
      { code: INGEST_INTAKE_ERROR_CODES.FILE_TOO_LARGE, status: 413 },
      { code: INGEST_INTAKE_ERROR_CODES.UNSUPPORTED_CONTENT_TYPE, status: 415 },
      { code: INGEST_INTAKE_ERROR_CODES.MALWARE_OR_TYPE_REJECTED, status: 422 },
    ] as const;

    for (const entry of cases) {
      const err = new IngestIntakeError({ code: entry.code, message: 'boom' });
      assert.equal(err.name, 'IngestIntakeError');
      assert.equal(err.code, entry.code);
      assert.equal(err.statusCode, entry.status);
      assert.equal(err.stage, 'upload');
      assert.equal(err.retryable, false);
    }
  });
});
