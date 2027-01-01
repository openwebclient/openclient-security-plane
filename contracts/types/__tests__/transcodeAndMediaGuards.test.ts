import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GOLDEN_ARTIFACT_KINDS,
  isGoldenArtifactKind,
  isMediaStreamKind,
  isTranscodeJob,
  isTranscodeJobStatus,
  isTranscodeRenditionTarget,
  MEDIA_STREAM_KINDS,
  TRANSCODE_JOB_STATUSES,
} from '../index.ts';

const VALID_RENDITION = {
  renditionId: '1080p-h264',
  videoCodec: 'h264',
  audioCodec: 'aac',
  width: 1920,
  height: 1080,
  videoBitrateKbps: 5000,
  audioBitrateKbps: 128,
};

const VALID_JOB = {
  schemaVersion: '1.0.0',
  jobId: 'job-1',
  assetId: 'asset-1',
  probeId: 'probe-1',
  status: TRANSCODE_JOB_STATUSES.QUEUED,
  outputPrefixUri: 's3://bucket/prefix/',
  renditions: [VALID_RENDITION],
  priority: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('MediaStreamKind & GoldenArtifactKind frozen enums', () => {
  it('validates MEDIA_STREAM_KINDS with isMediaStreamKind', () => {
    assert.equal(Object.isFrozen(MEDIA_STREAM_KINDS), true);
    for (const kind of Object.values(MEDIA_STREAM_KINDS)) {
      assert.equal(isMediaStreamKind(kind), true);
    }
    assert.equal(isMediaStreamKind('unknown'), false);
    assert.equal(isMediaStreamKind(undefined), false);
  });

  it('validates GOLDEN_ARTIFACT_KINDS with isGoldenArtifactKind', () => {
    assert.equal(Object.isFrozen(GOLDEN_ARTIFACT_KINDS), true);
    for (const kind of Object.values(GOLDEN_ARTIFACT_KINDS)) {
      assert.equal(isGoldenArtifactKind(kind), true);
    }
    assert.equal(isGoldenArtifactKind('audio'), false);
    assert.equal(isGoldenArtifactKind(123), false);
  });
});

describe('TranscodeJob frozen enum and payload guards', () => {
  it('validates TRANSCODE_JOB_STATUSES with isTranscodeJobStatus', () => {
    assert.equal(Object.isFrozen(TRANSCODE_JOB_STATUSES), true);
    for (const status of Object.values(TRANSCODE_JOB_STATUSES)) {
      assert.equal(isTranscodeJobStatus(status), true);
    }
    assert.equal(isTranscodeJobStatus('cancelled'), false);
    assert.equal(isTranscodeJobStatus(null), false);
  });

  it('validates rendition targets with isTranscodeRenditionTarget', () => {
    assert.equal(isTranscodeRenditionTarget(VALID_RENDITION), true);
    assert.equal(isTranscodeRenditionTarget({ ...VALID_RENDITION, width: 0 }), false);
    assert.equal(isTranscodeRenditionTarget({ ...VALID_RENDITION, videoCodec: '' }), false);
    assert.equal(isTranscodeRenditionTarget(null), false);
  });

  it('validates transcode job payloads with isTranscodeJob', () => {
    assert.equal(isTranscodeJob(VALID_JOB), true);
    assert.equal(isTranscodeJob({ ...VALID_JOB, updatedAt: '2026-01-01T00:05:00.000Z' }), true);
    assert.equal(isTranscodeJob({ ...VALID_JOB, status: 'invalid' }), false);
    assert.equal(isTranscodeJob({ ...VALID_JOB, renditions: 'not-an-array' }), false);
    assert.equal(isTranscodeJob({ ...VALID_JOB, renditions: [{ bad: true }] }), false);
    assert.equal(isTranscodeJob({ ...VALID_JOB, priority: Number.NaN }), false);
    assert.equal(isTranscodeJob({ ...VALID_JOB, updatedAt: '' }), false);
  });
});
