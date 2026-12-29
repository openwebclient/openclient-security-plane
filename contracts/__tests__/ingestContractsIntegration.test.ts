import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createDefaultSchemaRegistry,
  deserializeContract,
  serializeContract,
} from '../index.ts';
import {
  VALID_INGEST_ERROR,
  VALID_MEDIA_ASSET,
  VALID_PACKAGING_PROFILE,
  VALID_PROBE_RESULT,
  VALID_PUBLISHED_MANIFEST,
  VALID_TRANSCODE_JOB,
} from '../__fixtures__/index.ts';

describe('Ingestion Contracts End-to-End Hop Pipeline', () => {
  it('validates and deterministically round-trips every pipeline hop', () => {
    const registry = createDefaultSchemaRegistry();

    const assetWire = serializeContract(registry, 'MediaAsset', VALID_MEDIA_ASSET, { hop: 'upload' });
    const asset = deserializeContract(registry, 'MediaAsset', assetWire, { hop: 'probe-input' });
    assert.equal(asset.assetId, VALID_MEDIA_ASSET.assetId);

    const probeWire = serializeContract(registry, 'ProbeResult', VALID_PROBE_RESULT, { hop: 'probe-output' });
    const probe = deserializeContract(registry, 'ProbeResult', probeWire, { hop: 'transcode-input' });
    assert.equal(probe.assetId, asset.assetId);

    const jobWire = serializeContract(registry, 'TranscodeJob', VALID_TRANSCODE_JOB, { hop: 'transcode-dispatch' });
    const job = deserializeContract(registry, 'TranscodeJob', jobWire, { hop: 'worker-consume' });
    assert.equal(job.probeId, probe.probeId);

    const profileWire = serializeContract(registry, 'PackagingProfile', VALID_PACKAGING_PROFILE, { hop: 'package-config' });
    const profile = deserializeContract(registry, 'PackagingProfile', profileWire, { hop: 'packager-input' });
    assert.equal(profile.format, 'cmaf');

    const manifestWire = serializeContract(registry, 'PublishedManifest', VALID_PUBLISHED_MANIFEST, { hop: 'cdn-publish' });
    const manifest = deserializeContract(registry, 'PublishedManifest', manifestWire, { hop: 'catalog-sync' });
    assert.equal(manifest.jobId, job.jobId);

    const errorWire = serializeContract(registry, 'IngestError', VALID_INGEST_ERROR, { hop: 'dlq' });
    const errContract = deserializeContract(registry, 'IngestError', errorWire, { hop: 'alerting' });
    assert.equal(errContract.stage, 'probe');
  });
});
