import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import {
  INGEST_INTAKE_STATUSES,
  INGEST_MALWARE_SCAN_STATUSES,
  INGEST_PROBE_DECISIONS,
  INGEST_PROBE_ERROR_CODES,
} from '#contracts/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { IngestProbeError } from '#src/ingestProbe/index';
import { createServices } from '#src/services/index';
import type { SecurityAuditRecord } from '#src/types/event';

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

describe('IngestProbeService', () => {
  const validFfprobe = {
    format: { format_name: 'mov,mp4,m4a,3gp,3g2,mj2', duration: '120', size: '2048000', bit_rate: '136533' },
    streams: [
      { index: 0, codec_type: 'video', codec_name: 'h264', width: 1920, height: 1080, avg_frame_rate: '24000/1001' },
      { index: 1, codec_type: 'audio', codec_name: 'aac', channels: 2, tags: { language: 'eng' } },
      { index: 2, codec_type: 'subtitle', codec_name: 'webvtt', tags: { language: 'eng' } },
    ],
  };

  it('probes validated asset, persists IngestProbeRecord, and marks manifest ready', async () => {
    const audits: SecurityAuditRecord[] = [];
    const services = createServices(mockSecurityPlaneConfig(), {
      nowEpochSec: () => 1_700_000_000,
      onAudit: (rec) => audits.push(rec),
    });

    const checksum = sha256('golden-mp4');
    const submitted = await services.ingestIntakeService.submitUpload({
      tenantId: 'tenant-1',
      idempotencyKey: 'idem-probe-1',
      filename: 'movie.mp4',
      contentType: 'video/mp4',
      fileSizeBytes: 2048000,
      checksumSha256: checksum,
    });
    await services.ingestIntakeService.finalizeUpload({
      tenantId: 'tenant-1',
      assetId: submitted.manifest.assetId,
      observedSizeBytes: 2048000,
      observedChecksumSha256: checksum,
      malwareScanStatus: INGEST_MALWARE_SCAN_STATUSES.CLEAN,
      magicBytesHex: '0000002066747970',
    });

    const res = await services.ingestProbeService.probeAndValidate({
      tenantId: 'tenant-1',
      assetId: submitted.manifest.assetId,
      ffprobeOutput: validFfprobe,
      loudness: { integratedLufs: -16, truePeakDbtp: -1.5 },
    });

    assert.equal(res.passed, true);
    assert.equal(res.quarantined, false);
    assert.equal(res.record.decision, INGEST_PROBE_DECISIONS.PASSED);
    assert.equal(res.manifest.status, INGEST_INTAKE_STATUSES.READY);
    const loaded = await services.ingestProbeService.getProbeRecord('tenant-1', submitted.manifest.assetId);
    assert.deepEqual(loaded, res.record);
    assert.ok(audits.some((a) => a.eventType === 'SECURITY_INGEST_PROBE_PASSED'));
  });

  it('quarantines asset, routes IngestError to DLQ, and throws IngestProbeError on policy violation', async () => {
    const audits: SecurityAuditRecord[] = [];
    const services = createServices(mockSecurityPlaneConfig(), {
      nowEpochSec: () => 1_700_000_000,
      onAudit: (rec) => audits.push(rec),
    });

    const checksum = sha256('bad-avi');
    const submitted = await services.ingestIntakeService.submitUpload({
      tenantId: 'tenant-1',
      idempotencyKey: 'idem-probe-2',
      filename: 'bad.mp4',
      contentType: 'video/mp4',
      fileSizeBytes: 1024,
      checksumSha256: checksum,
    });
    await services.ingestIntakeService.finalizeUpload({
      tenantId: 'tenant-1',
      assetId: submitted.manifest.assetId,
      observedSizeBytes: 1024,
      observedChecksumSha256: checksum,
      malwareScanStatus: INGEST_MALWARE_SCAN_STATUSES.CLEAN,
      magicBytesHex: '0000002066747970',
    });

    let caught: unknown;
    try {
      await services.ingestProbeService.probeAndValidate({
        tenantId: 'tenant-1',
        assetId: submitted.manifest.assetId,
        ffprobeOutput: {
          format: { format_name: 'avi', duration: '10', size: '1024' },
          streams: [{ index: 0, codec_type: 'video', codec_name: 'mpeg2video', width: 640, height: 480 }],
        },
      });
    } catch (err) {
      caught = err;
    }

    assert.ok(caught instanceof IngestProbeError);
    assert.equal(caught.code, INGEST_PROBE_ERROR_CODES.UNSUPPORTED_CODEC);
    assert.equal(caught.ingestError?.stage, 'validation');

    const manifest = await services.ingestIntakeService.getManifest('tenant-1', submitted.manifest.assetId);
    assert.equal(manifest?.status, INGEST_INTAKE_STATUSES.QUARANTINED);

    const probeRecord = await services.ingestProbeService.getProbeRecord('tenant-1', submitted.manifest.assetId);
    assert.equal(probeRecord?.decision, INGEST_PROBE_DECISIONS.QUARANTINED);
    assert.equal(probeRecord?.dlqRouted, true);

    const dlqItem = await services.store.getItem(
      `INGEST_ASSET#tenant-1#${submitted.manifest.assetId}`,
      `PROBE_DLQ#${probeRecord?.probeId ?? ''}`,
      true,
    );
    assert.ok(dlqItem !== null);
    assert.ok(audits.some((a) => a.eventType === 'SECURITY_INGEST_PROBE_QUARANTINED'));
  });
});
