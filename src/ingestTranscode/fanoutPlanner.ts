import { createHash } from 'node:crypto';
import {
  PACKAGING_FORMATS,
  TRANSCODE_JOB_STATUSES,
  type PackagingFormat,
  type PackagingProfile,
  type PublishedManifest,
  type TranscodeJob,
} from '#contracts/index';
import { planAudioTracks, planSubtitleTracks } from './audioSubtitlePlanner.ts';
import { INGEST_TRANSCODE_LIMITS } from './constants.ts';
import {
  INGEST_TRANSCODE_SCHEMA_VERSION,
  SUBTITLE_TARGET_FORMATS,
  TRANSCODE_ERROR_CODES,
  TRANSCODE_MODES,
  type TranscodeAuditDecision,
  type TranscodeFanoutInput,
  type TranscodeFanoutResult,
} from './contracts.ts';
import { resolveDrmPackagingConfig } from './drmHook.ts';
import { IngestTranscodeError } from './IngestTranscodeError.ts';
import { buildPerTitleLadder } from './ladderBuilder.ts';
import {
  buildManifestVariants,
  buildPublishedManifest,
  emitDashMpdXml,
  emitHlsMasterPlaylist,
} from './manifestEmitter.ts';

export function deterministicId(prefix: string, seed: string): string {
  return `${prefix}-${createHash('sha256').update(seed).digest('hex').slice(0, 16)}`;
}

function resolveSegmentDuration(value?: number): number {
  const raw = value ?? INGEST_TRANSCODE_LIMITS.defaultSegmentDurationSeconds;
  if (
    !Number.isInteger(raw) ||
    raw < INGEST_TRANSCODE_LIMITS.minSegmentDurationSeconds ||
    raw > INGEST_TRANSCODE_LIMITS.maxSegmentDurationSeconds
  ) {
    throw new IngestTranscodeError({
      code: TRANSCODE_ERROR_CODES.INVALID_INPUT,
      message: `segmentDurationSeconds must be an integer between ${INGEST_TRANSCODE_LIMITS.minSegmentDurationSeconds} and ${INGEST_TRANSCODE_LIMITS.maxSegmentDurationSeconds}.`,
    });
  }

  return raw;
}

/** Builds the complete deterministic transcode and packaging fan-out plan. */
export function buildTranscodeFanoutPlan(
  input: TranscodeFanoutInput,
  tenantId: string,
  assetId: string,
  nowIso: string,
): TranscodeFanoutResult {
  const mode = input.mode ?? TRANSCODE_MODES.CI;
  const format: PackagingFormat = input.packagingFormat ?? PACKAGING_FORMATS.CMAF;
  const segmentDurationSeconds = resolveSegmentDuration(input.segmentDurationSeconds);
  const outputPrefixUri = input.outputPrefixUri ?? `s3://ingest-packaged/${tenantId}/${assetId}`;
  const { config: drmConfig, keyId } = resolveDrmPackagingConfig(mode, input.drm);

  const ladder = buildPerTitleLadder({
    probeResult: input.probeResult,
    ...(input.complexityTier !== undefined ? { complexityTier: input.complexityTier } : {}),
    ...(input.complexityScore !== undefined ? { complexityScore: input.complexityScore } : {}),
    ...(input.isHdr !== undefined ? { isHdr: input.isHdr } : {}),
  });

  const audioTracks = planAudioTracks(input.probeResult.streams);
  const subtitleTracks = planSubtitleTracks(
    input.probeResult.streams,
    input.subtitleTargetFormat ?? SUBTITLE_TARGET_FORMATS.WEBVTT,
  );

  const seed = `${tenantId}:${assetId}:${input.probeResult.probeId}:${format}:${mode}:${ladder.complexityMultiplier}`;
  const jobId = deterministicId('job', seed);
  const profileId = deterministicId('prof', `${seed}:${keyId}`);
  const manifestId = deterministicId('man', `${jobId}:${profileId}`);

  const job: TranscodeJob = {
    schemaVersion: INGEST_TRANSCODE_SCHEMA_VERSION,
    jobId,
    assetId,
    probeId: input.probeResult.probeId,
    status: TRANSCODE_JOB_STATUSES.QUEUED,
    outputPrefixUri,
    renditions: ladder.renditions,
    priority: input.priority ?? INGEST_TRANSCODE_LIMITS.defaultPriority,
    createdAt: nowIso,
  };

  const packagingProfile: PackagingProfile = {
    schemaVersion: INGEST_TRANSCODE_SCHEMA_VERSION,
    profileId,
    name: `${format}-${mode}`,
    format,
    segmentDurationSeconds,
    encryptionRequired: drmConfig.enabled,
    drm: drmConfig,
    createdAt: nowIso,
  };

  const variants = buildManifestVariants(outputPrefixUri, ladder.renditions);
  const publishedManifest: PublishedManifest = buildPublishedManifest({
    manifestId,
    assetId,
    jobId,
    profileId,
    format,
    outputPrefixUri,
    variants,
    publishedAt: nowIso,
  });

  const auditDecision: TranscodeAuditDecision = {
    schemaVersion: INGEST_TRANSCODE_SCHEMA_VERSION,
    assetId,
    probeId: input.probeResult.probeId,
    complexityTier: ladder.complexityTier,
    complexityMultiplier: ladder.complexityMultiplier,
    selectedRungIds: ladder.selectedRungIds,
    skippedRungIds: ladder.skippedRungIds,
    audioTrackIds: audioTracks.map((track) => track.trackId),
    subtitleTrackIds: subtitleTracks.map((track) => track.trackId),
    drmSystems: drmConfig.systems,
    decidedAt: nowIso,
  };

  return {
    schemaVersion: INGEST_TRANSCODE_SCHEMA_VERSION,
    job,
    packagingProfile,
    publishedManifest,
    audioTracks,
    subtitleTracks,
    hlsMasterPlaylist: emitHlsMasterPlaylist(variants, audioTracks, subtitleTracks),
    dashMpdXml: emitDashMpdXml({
      durationMs: input.probeResult.durationMs,
      segmentDurationSeconds,
      variants,
      drm: drmConfig,
      keyId,
    }),
    auditDecision,
  };
}
