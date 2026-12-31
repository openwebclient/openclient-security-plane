import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDeterministicPresigner } from '../presigner.ts';

const SHA_A = 'a'.repeat(64);

describe('ingestIntake presigner', () => {
  it('produces deterministic presigned PUT grant with content-addressed key and checksum headers', () => {
    const presigner = createDeterministicPresigner('https://uploads.openclient.local/', 'test-signing-key');
    const req = {
      objectKey: `assets/${SHA_A}/movie.mp4`,
      contentType: 'video/mp4',
      fileSizeBytes: 4096,
      checksumSha256: SHA_A,
      expiresAtEpochSec: 1_767_225_600,
    };

    const grantA = presigner.presignPut(req);
    const grantB = presigner.presignPut(req);

    assert.deepEqual(grantA, grantB);
    assert.equal(grantA.method, 'PUT');
    assert.equal(grantA.objectKey, req.objectKey);
    assert.equal(grantA.headers['content-type'], 'video/mp4');
    assert.equal(grantA.headers['content-length'], '4096');
    assert.equal(grantA.headers['x-amz-checksum-sha256'], SHA_A);
    assert.ok(grantA.uploadUrl.startsWith(`https://uploads.openclient.local/assets/${SHA_A}/movie.mp4?`));
    assert.ok(grantA.uploadUrl.includes('X-Ingest-Signature='));
  });
});
