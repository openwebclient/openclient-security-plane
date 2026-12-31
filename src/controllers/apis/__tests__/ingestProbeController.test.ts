import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import { INGEST_MALWARE_SCAN_STATUSES } from '#contracts/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { createSecurityPlaneRouter } from '#src/router/index';
import { createServices } from '#src/services/index';
import type { HttpRequestEvent } from '#src/types/event';

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

function makeReq(
  method: string,
  path: string,
  body: Record<string, unknown> | null = null,
): HttpRequestEvent {
  return { method, path, headers: {}, query: {}, pathParams: {}, body, correlationId: 'corr-probe-test' };
}

describe('ingestProbeController', () => {
  it('routes POST /v1/ingest/probe/validate and GET /v1/ingest/probe/{tenantId}/{assetId}', async () => {
    const services = createServices(mockSecurityPlaneConfig(), { nowEpochSec: () => 1_700_000_000 });
    const router = createSecurityPlaneRouter(services);

    const checksum = sha256('ctrl-probe');
    const submitRes = await router(
      makeReq('POST', '/v1/ingest/intake', {
        tenantId: 'tenant-1',
        idempotencyKey: 'idem-ctrl-1',
        filename: 'video.mp4',
        contentType: 'video/mp4',
        fileSizeBytes: 1024,
        checksumSha256: checksum,
      }),
    );
    assert.equal(submitRes.statusCode, 201);
    const submitData = submitRes.body.data;
    assert.ok(submitData && typeof submitData === 'object');
    const manifest = Reflect.get(submitData, 'manifest');
    assert.ok(manifest && typeof manifest === 'object');
    const assetId = String(Reflect.get(manifest, 'assetId'));

    const finRes = await router(
      makeReq('POST', `/v1/ingest/intake/tenant-1/${assetId}/finalize`, {
        observedSizeBytes: 1024,
        observedChecksumSha256: checksum,
        malwareScanStatus: INGEST_MALWARE_SCAN_STATUSES.CLEAN,
        magicBytesHex: '0000002066747970',
      }),
    );
    assert.equal(finRes.statusCode, 200);

    const probeRes = await router(
      makeReq('POST', '/v1/ingest/probe/validate', {
        tenantId: 'tenant-1',
        assetId,
        ffprobeOutput: {
          format: { format_name: 'mp4', duration: '30', size: '1024' },
          streams: [
            { index: 0, codec_type: 'video', codec_name: 'h264', width: 1280, height: 720 },
            { index: 1, codec_type: 'audio', codec_name: 'aac', channels: 2 },
          ],
        },
      }),
    );
    assert.equal(probeRes.statusCode, 200);

    const getRes = await router(makeReq('GET', `/v1/ingest/probe/tenant-1/${assetId}`));
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.headers?.['cache-control'], 'no-store');
  });

  it('returns 400 on missing body and 404 on unknown probe record', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const router = createSecurityPlaneRouter(services);

    const badReq = await router(makeReq('POST', '/v1/ingest/probe/validate'));
    assert.equal(badReq.statusCode, 400);

    const notFound = await router(makeReq('GET', '/v1/ingest/probe/tenant-1/missing'));
    assert.equal(notFound.statusCode, 404);
  });
});
