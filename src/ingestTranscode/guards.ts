import type { DrmSystem, PackagingFormat, ProbeResult } from '#contracts/index';
import {
  LADDER_COMPLEXITY_TIERS,
  SUBTITLE_TARGET_FORMATS,
  TRANSCODE_MODES,
  type LadderComplexityTier,
  type SubtitleTargetFormat,
  type TranscodeFanoutInput,
  type TranscodeMode,
} from './contracts.ts';

const VALID_MODES: ReadonlySet<string> = new Set(Object.values(TRANSCODE_MODES));
const VALID_TIERS: ReadonlySet<string> = new Set(Object.values(LADDER_COMPLEXITY_TIERS));
const VALID_SUBTITLES: ReadonlySet<string> = new Set(Object.values(SUBTITLE_TARGET_FORMATS));
const VALID_FORMATS: ReadonlySet<string> = new Set(['hls', 'dash', 'cmaf']);
const VALID_DRM_SYSTEMS: ReadonlySet<string> = new Set([
  'widevine',
  'fairplay',
  'playready',
  'clearkey',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** Type guard for `TranscodeMode`. */
export function isTranscodeMode(value: unknown): value is TranscodeMode {
  return typeof value === 'string' && VALID_MODES.has(value);
}

/** Type guard for `LadderComplexityTier`. */
export function isLadderComplexityTier(value: unknown): value is LadderComplexityTier {
  return typeof value === 'string' && VALID_TIERS.has(value);
}

/** Type guard for `SubtitleTargetFormat`. */
export function isSubtitleTargetFormat(value: unknown): value is SubtitleTargetFormat {
  return typeof value === 'string' && VALID_SUBTITLES.has(value);
}

/** Type guard for `PackagingFormat`. */
export function isPackagingFormat(value: unknown): value is PackagingFormat {
  return typeof value === 'string' && VALID_FORMATS.has(value);
}

/** Type guard for `DrmSystem`. */
export function isDrmSystem(value: unknown): value is DrmSystem {
  return typeof value === 'string' && VALID_DRM_SYSTEMS.has(value);
}

function isProbeResultLike(value: unknown): value is ProbeResult {
  if (!isRecord(value)) return false;

  return (
    isNonEmptyString(value['assetId']) &&
    isNonEmptyString(value['probeId']) &&
    isNonEmptyString(value['containerFormat']) &&
    typeof value['durationMs'] === 'number' &&
    Array.isArray(value['streams'])
  );
}

/** Type guard validating a `TranscodeFanoutInput` payload. */
export function isTranscodeFanoutInput(value: unknown): value is TranscodeFanoutInput {
  if (!isRecord(value)) return false;
  if (!isNonEmptyString(value['tenantId']) || !isNonEmptyString(value['assetId'])) {
    return false;
  }
  if (!isProbeResultLike(value['probeResult'])) return false;

  if (value['mode'] !== undefined && !isTranscodeMode(value['mode'])) return false;
  if (
    value['packagingFormat'] !== undefined &&
    !isPackagingFormat(value['packagingFormat'])
  ) {
    return false;
  }

  if (
    value['complexityTier'] !== undefined &&
    !isLadderComplexityTier(value['complexityTier'])
  ) {
    return false;
  }
  if (
    value['subtitleTargetFormat'] !== undefined &&
    !isSubtitleTargetFormat(value['subtitleTargetFormat'])
  ) {
    return false;
  }
  if (
    value['complexityScore'] !== undefined &&
    (typeof value['complexityScore'] !== 'number' || !Number.isFinite(value['complexityScore']))
  ) {
    return false;
  }

  return true;
}
