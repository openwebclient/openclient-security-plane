import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ADMIN_INGEST_CAPABILITY,
  isContractErrorShape,
  isL0ResourceEnvelope,
  isMultipartUploadAbortInput,
  isMultipartUploadCompleteInput,
  isMultipartUploadCompleteStatus,
  isMultipartUploadInitInput,
  isPlaybackSourceDescriptor,
  isScheduledTaskState,
  L0_CONTRACT_VERSION,
  toL0CatalogEnvelope,
  toL0ItemEnvelope,
  toL1MultipartUploadResult,
  toPlaybackSourceDescriptor,
} from '#contracts/index';

describe('L0/L1 OTT & Multipart Contract Mappers and Guards', () => {
  const sampleItem = {
    id: 'ott-cosmos-01',
    title: 'Tears of Steel',
    type: 'movie',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    format: 'hls',
    subtitleTracks: ['off', 'en-US', 'es-419'],
  } as const;

  it('maps OttCatalogItemProjection to valid L0 PlaybackSourceDescriptor and L0ResourceEnvelope', () => {
    const playback = toPlaybackSourceDescriptor(sampleItem, {
      drmScheme: 'widevine',
      videoCodec: 'h264',
      audioCodec: 'aac',
      bitrateBps: 4_500_000,
    });

    assert.equal(isPlaybackSourceDescriptor(playback), true);
    assert.equal(playback.url, sampleItem.streamUrl);
    assert.equal(playback.protocol, 'hls');
    assert.equal(playback.drmScheme, 'widevine');
    assert.equal(playback.subtitles.length, 2);
    assert.equal(playback.subtitles[0]?.language, 'en-US');
    assert.equal(playback.subtitles[0]?.default, true);

    const itemEnv = toL0ItemEnvelope(sampleItem, { requestId: 'req-1' });
    assert.equal(isL0ResourceEnvelope(itemEnv), true);
    assert.equal(itemEnv.contractVersion, L0_CONTRACT_VERSION);
    assert.equal(itemEnv.capabilities[ADMIN_INGEST_CAPABILITY], true);

    const catalogEnv = toL0CatalogEnvelope([sampleItem], { requestId: 'req-2' });
    assert.equal(isL0ResourceEnvelope(catalogEnv), true);
    assert.equal(catalogEnv.meta.pagination?.totalCount, 1);
  });

  it('maps #64 MultipartCommitOutcomeProjection to L1 MultipartUploadCompleteResult', () => {
    const result = toL1MultipartUploadResult({
      uploadId: 'up-123',
      documentId: 'asset-456',
      committedVersion: 3,
      stateHash: 'sha256-abc',
    });

    assert.equal(result.uploadId, 'up-123');
    assert.equal(result.assetId, 'asset-456');
    assert.equal(result.objectKey, 'documents/asset-456/v3');
    assert.equal(result.status, 'completed');
    assert.equal(isMultipartUploadCompleteStatus(result.status), true);
  });

  it('validates L0 and L1 runtime type guards', () => {
    assert.equal(
      isContractErrorShape({
        code: 'FORBIDDEN',
        status: 403,
        retryable: false,
        providerId: 'openclient-security-plane',
        correlationId: 'corr-1',
        message: 'Denied',
      }),
      true,
    );
    assert.equal(isContractErrorShape({ code: 'FORBIDDEN', status: 99 }), false);
    assert.equal(isL0ResourceEnvelope(null), false);
    assert.equal(isPlaybackSourceDescriptor({ url: '' }), false);

    assert.equal(
      isMultipartUploadInitInput({
        filename: 'movie.mkv',
        contentType: 'video/x-matroska',
        sizeBytes: 1024,
      }),
      true,
    );
    assert.equal(isMultipartUploadInitInput({ filename: '' }), false);

    assert.equal(
      isMultipartUploadCompleteInput({
        uploadId: 'up-1',
        parts: [{ partNumber: 1, etag: 'etag-1' }],
      }),
      true,
    );
    assert.equal(isMultipartUploadCompleteInput({ uploadId: 'up-1', parts: [{ partNumber: 1 }] }), false);

    assert.equal(isMultipartUploadAbortInput({ uploadId: 'up-1', reason: 'cancelled' }), true);
    assert.equal(isMultipartUploadAbortInput({ uploadId: '' }), false);

    assert.equal(isScheduledTaskState('running'), true);
    assert.equal(isScheduledTaskState('unknown'), false);
  });
});
