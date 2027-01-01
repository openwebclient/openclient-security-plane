import {
  MEDIA_STREAM_KINDS,
  type MediaStreamInfo,
  type ProbeResult,
  type TranscodeRenditionTarget,
} from '#contracts/index';
import {
  COMPLEXITY_MULTIPLIERS,
  DEFAULT_CMAF_VIDEO_RUNGS,
  INGEST_TRANSCODE_LIMITS,
} from './constants.ts';
import {
  LADDER_COMPLEXITY_TIERS,
  TRANSCODE_ERROR_CODES,
  type LadderComplexityTier,
} from './contracts.ts';
import { IngestTranscodeError } from './IngestTranscodeError.ts';

/** Result of building a complexity-driven per-title encoding ladder. */
export interface BuiltLadderPlan {
  readonly renditions: readonly TranscodeRenditionTarget[];
  readonly selectedRungIds: readonly string[];
  readonly skippedRungIds: readonly string[];
  readonly complexityTier: LadderComplexityTier;
  readonly complexityMultiplier: number;
}

function toEvenDimension(value: number): number {
  const rounded = Math.max(2, Math.round(value));

  return rounded % 2 === 0 ? rounded : rounded - 1;
}

function resolvePrimaryVideoStream(probeResult: ProbeResult): MediaStreamInfo {
  const videoStream = probeResult.streams.find((stream) => stream.kind === MEDIA_STREAM_KINDS.VIDEO);
  if (!videoStream) {
    throw new IngestTranscodeError({
      code: TRANSCODE_ERROR_CODES.NO_ELIGIBLE_RUNGS,
      message: `Asset "${probeResult.assetId}" has no video stream for ladder generation.`,
    });
  }

  return videoStream;
}

function resolveComplexity(
  tier?: LadderComplexityTier,
  score?: number,
): { tier: LadderComplexityTier; multiplier: number } {
  const resolvedTier = tier ?? LADDER_COMPLEXITY_TIERS.MEDIUM;
  if (score === undefined) {
    return { tier: resolvedTier, multiplier: COMPLEXITY_MULTIPLIERS[resolvedTier] };
  }
  const clamped = Math.min(
    INGEST_TRANSCODE_LIMITS.maxComplexityScore,
    Math.max(INGEST_TRANSCODE_LIMITS.minComplexityScore, score),
  );

  return { tier: resolvedTier, multiplier: Number(clamped.toFixed(3)) };
}

function resolveAudioCodec(probeResult: ProbeResult): string {
  const audioStream = probeResult.streams.find((stream) => stream.kind === MEDIA_STREAM_KINDS.AUDIO);
  if (audioStream?.codec === 'eac3' || audioStream?.codec === 'ac3') {
    return 'eac3';
  }

  return 'aac';
}

/**
 * Builds a deterministic per-title CMAF/fMP4 encoding ladder without upscaling
 * above the source video resolution, scaling bitrates by content complexity.
 */
export function buildPerTitleLadder(params: {
  readonly probeResult: ProbeResult;
  readonly complexityTier?: LadderComplexityTier;
  readonly complexityScore?: number;
  readonly isHdr?: boolean;
}): BuiltLadderPlan {
  const videoStream = resolvePrimaryVideoStream(params.probeResult);
  const sourceWidth = videoStream.width ?? 1_920;
  const sourceHeight = videoStream.height ?? 1_080;
  const aspectRatio = sourceWidth > 0 && sourceHeight > 0 ? sourceWidth / sourceHeight : 16 / 9;

  const { tier, multiplier } = resolveComplexity(params.complexityTier, params.complexityScore);
  const audioCodec = resolveAudioCodec(params.probeResult);

  const renditions: TranscodeRenditionTarget[] = [];
  const selectedRungIds: string[] = [];
  const skippedRungIds: string[] = [];

  for (const rung of DEFAULT_CMAF_VIDEO_RUNGS) {
    if (rung.height > sourceHeight && rung.width > sourceWidth) {
      skippedRungIds.push(rung.rungId);
      continue;
    }
    const targetHeight = Math.min(rung.height, sourceHeight);
    const targetWidth = toEvenDimension(targetHeight * aspectRatio);
    const videoCodec = params.isHdr === true || rung.height >= 2_160 ? 'hevc' : 'h264';
    const videoBitrateKbps = Math.max(150, Math.round(rung.baseVideoBitrateKbps * multiplier));

    selectedRungIds.push(rung.rungId);
    renditions.push({
      renditionId: `${rung.rungId}-${videoCodec}`,
      videoCodec,
      audioCodec,
      width: targetWidth,
      height: toEvenDimension(targetHeight),
      videoBitrateKbps,
      audioBitrateKbps: rung.audioBitrateKbps,
    });
  }

  if (renditions.length === 0) {
    throw new IngestTranscodeError({
      code: TRANSCODE_ERROR_CODES.NO_ELIGIBLE_RUNGS,
      message: `No eligible ladder rungs for source resolution ${sourceWidth}x${sourceHeight}.`,
    });
  }

  return {
    renditions,
    selectedRungIds,
    skippedRungIds,
    complexityTier: tier,
    complexityMultiplier: multiplier,
  };
}
