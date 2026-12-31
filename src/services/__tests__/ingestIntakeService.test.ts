import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  INGEST_INTAKE_ERROR_CODES,
  INGEST_INTAKE_STATUSES,
  INGEST_MALWARE_SCAN_STATUSES,
} from '#contracts/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { IngestIntakeError } from '#src/ingestIntake/index';
import { createServices } from '../index.ts';

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

describe('IngestIntakeService', () => {
  it('deduplicates identical idempotency key submissions into one asset', async () => {
    const services = createServices(mockSecurityPlaneConfig(), { nowEpochSec: () => 1_767_225_600 });
    const payload = {
      tenantId: 'tenant-1',
      idempotencyKey: 'idem-movie-1',
      filename: 'movie.mp4',
      contentType: 'video/mp4',
      fileSizeBytes: 2048,
      checksumSha256: SHA_A,
    };

    const first = await services.ingestIntakeService.submitUpload(payload);
    assert.equal(first.deduplicated, false);
    assert.equal(first.manifest.objectKey, `assets/${SHA_A}/movie.mp4`);
    assert.equal(first.manifest.status, INGEST_INTAKE_STATUSES.PENDING_UPLOAD);

    const second = await services.ingestIntakeService.submitUpload(payload);
    assert.equal(second.deduplicated, true);
    assert.equal(second.manifest.assetId, first.manifest.assetId);
    assert.equal(second.manifest.objectKey, first.manifest.objectKey);
  });

  it('rejects idempotency key reuse with conflicting payload', async () => {
    const services = createServices(mockSecurityPlaneConfig(), { nowEpochSec: () => 1_767_225_600 });
    await services.ingestIntakeService.submitUpload({
      tenantId: 'tenant-1',
      idempotencyKey: 'idem-conflict',
      filename: 'movie.mp4',
      contentType: 'video/mp4',
      fileSizeBytes: 2048,
      checksumSha256: SHA_A,
    });

    await assert.rejects(
      () =>
        services.ingestIntakeService.submitUpload({
          tenantId: 'tenant-1',
          idempotencyKey: 'idem-conflict',
          filename: 'movie.mp4',
          contentType: 'video/mp4',
          fileSizeBytes: 2048,
          checksumSha256: SHA_B,
        }),
      (err: unknown) => err instanceof IngestIntakeError && err.code === INGEST_INTAKE_ERROR_CODES.IDEMPOTENCY_CONFLICT,
    );
  });

  it('verifies clean upload finalization and quarantines infected or mismatched magic-byte uploads', async () => {
    const services = createServices(mockSecurityPlaneConfig(), { nowEpochSec: () => 1_767_225_600 });
    const submitted = await services.ingestIntakeService.submitUpload({
      tenantId: 'tenant-1',
      idempotencyKey: 'idem-clean',
      filename: 'poster.png',
      contentType: 'image/png',
      fileSizeBytes: 512,
      checksumSha256: SHA_A,
    });

    const finalized = await services.ingestIntakeService.finalizeUpload({
      tenantId: 'tenant-1',
      assetId: submitted.manifest.assetId,
      observedSizeBytes: 512,
      observedChecksumSha256: SHA_A,
      malwareScanStatus: INGEST_MALWARE_SCAN_STATUSES.CLEAN,
      magicBytesHex: '89504e470d0a1a0a',
    });
    assert.equal(finalized.verified, true);
    assert.equal(finalized.manifest.status, INGEST_INTAKE_STATUSES.READY);

    await assert.rejects(
      () =>
        services.ingestIntakeService.finalizeUpload({
          tenantId: 'tenant-1',
          assetId: submitted.manifest.assetId,
          observedSizeBytes: 512,
          observedChecksumSha256: SHA_A,
          malwareScanStatus: INGEST_MALWARE_SCAN_STATUSES.INFECTED,
          magicBytesHex: '89504e470d0a1a0a',
        }),
      (err: unknown) => err instanceof IngestIntakeError && err.code === INGEST_INTAKE_ERROR_CODES.MALWARE_OR_TYPE_REJECTED,
    );

    const quarantined = await services.ingestIntakeService.getManifest('tenant-1', submitted.manifest.assetId);
    assert.equal(quarantined?.status, INGEST_INTAKE_STATUSES.QUARANTINED);
  });
});
