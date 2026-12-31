import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INGEST_MALWARE_SCAN_STATUSES } from '#contracts/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { composePipeline } from '#src/middleware/pipeline';
import { createServices } from '#src/services/index';
import {
  finalizeIngestIntakeController,
  getIngestManifestController,
  submitIngestIntakeController,
} from '../ingestIntakeController.ts';

const SHA_A = 'a'.repeat(64);

describe('ingestIntakeController', () => {
  it('handles submit (201/200), finalize (200), get (200/404), and typed errors', async () => {
    const services = createServices(mockSecurityPlaneConfig(), { nowEpochSec: () => 1_767_225_600 });
    const submitPipe = composePipeline(services, submitIngestIntakeController);
    const finalizePipe = composePipeline(services, finalizeIngestIntakeController);
    const getPipe = composePipeline(services, getIngestManifestController);

    const missingBody = await submitPipe({
      method: 'POST',
      path: '/v1/ingest/intake',
      headers: {},
      query: {},
      pathParams: {},
      body: null,
      correlationId: 'c1',
    });
    assert.equal(missingBody.statusCode, 400);

    const created = await submitPipe({
      method: 'POST',
      path: '/v1/ingest/intake',
      headers: {},
      query: {},
      pathParams: {},
      body: {
        tenantId: 'tenant-1',
        idempotencyKey: 'ctrl-1',
        filename: 'clip.mp4',
        contentType: 'video/mp4',
        fileSizeBytes: 1024,
        checksumSha256: SHA_A,
      },
      correlationId: 'c2',
    });
    assert.equal(created.statusCode, 201);

    const deduped = await submitPipe({
      method: 'POST',
      path: '/v1/ingest/intake',
      headers: {},
      query: {},
      pathParams: {},
      body: {
        tenantId: 'tenant-1',
        idempotencyKey: 'ctrl-1',
        filename: 'clip.mp4',
        contentType: 'video/mp4',
        fileSizeBytes: 1024,
        checksumSha256: SHA_A,
      },
      correlationId: 'c3',
    });
    assert.equal(deduped.statusCode, 200);

    const manifest = await services.ingestIntakeService.getManifest('tenant-1', 'asset-does-not-exist');
    assert.equal(manifest, null);

    const notFound = await getPipe({
      method: 'GET',
      path: '/v1/ingest/intake/tenant-1/asset-does-not-exist',
      headers: {},
      query: {},
      pathParams: { tenantId: 'tenant-1', assetId: 'asset-does-not-exist' },
      body: null,
      correlationId: 'c4',
    });
    assert.equal(notFound.statusCode, 404);

    const submitData = await services.ingestIntakeService.submitUpload({
      tenantId: 'tenant-1',
      idempotencyKey: 'ctrl-1',
      filename: 'clip.mp4',
      contentType: 'video/mp4',
      fileSizeBytes: 1024,
      checksumSha256: SHA_A,
    });

    const finalized = await finalizePipe({
      method: 'POST',
      path: `/v1/ingest/intake/tenant-1/${submitData.manifest.assetId}/finalize`,
      headers: {},
      query: {},
      pathParams: { tenantId: 'tenant-1', assetId: submitData.manifest.assetId },
      body: {
        observedSizeBytes: 1024,
        observedChecksumSha256: SHA_A,
        malwareScanStatus: INGEST_MALWARE_SCAN_STATUSES.CLEAN,
        magicBytesHex: '0000001866747970',
      },
      correlationId: 'c5',
    });
    assert.equal(finalized.statusCode, 200);

    const fetched = await getPipe({
      method: 'GET',
      path: `/v1/ingest/intake/tenant-1/${submitData.manifest.assetId}`,
      headers: {},
      query: {},
      pathParams: { tenantId: 'tenant-1', assetId: submitData.manifest.assetId },
      body: null,
      correlationId: 'c6',
    });
    assert.equal(fetched.statusCode, 200);
  });
});
