import type { ProbeResult } from '#contracts/index';
import {
  SUBTITLE_SOURCE_FORMATS,
  TRICKPLAY_MODES,
  TRICKPLAY_OUTPUT_FORMATS,
  type SubtitleSourceFormat,
  type SubtitleTrackInput,
  type TrickplayMode,
  type TrickplayOutputFormat,
  type TrickplaySubtitlesInput,
} from './contracts.ts';

const VALID_MODES: ReadonlySet<string> = new Set(Object.values(TRICKPLAY_MODES));
const VALID_SUBTITLE_FORMATS: ReadonlySet<string> = new Set(
  Object.values(SUBTITLE_SOURCE_FORMATS),
);
const VALID_OUTPUT_FORMATS: ReadonlySet<string> = new Set(
  Object.values(TRICKPLAY_OUTPUT_FORMATS),
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** Type guard for `TrickplayMode`. */
export function isTrickplayMode(value: unknown): value is TrickplayMode {
  return typeof value === 'string' && VALID_MODES.has(value);
}

/** Type guard for `SubtitleSourceFormat`. */
export function isSubtitleSourceFormat(value: unknown): value is SubtitleSourceFormat {
  return typeof value === 'string' && VALID_SUBTITLE_FORMATS.has(value);
}

/** Type guard for `TrickplayOutputFormat`. */
export function isTrickplayOutputFormat(value: unknown): value is TrickplayOutputFormat {
  return typeof value === 'string' && VALID_OUTPUT_FORMATS.has(value);
}

function isProbeResultLike(value: unknown): value is ProbeResult {
  if (!isRecord(value)) return false;

  return (
    isNonEmptyString(value['assetId']) &&
    isNonEmptyString(value['probeId']) &&
    isNonEmptyString(value['containerFormat']) &&
    typeof value['durationMs'] === 'number' &&
    Number.isFinite(value['durationMs']) &&
    value['durationMs'] > 0 &&
    Array.isArray(value['streams'])
  );
}

function isSubtitleTrackInputLike(value: unknown): value is SubtitleTrackInput {
  if (!isRecord(value)) return false;

  return (
    isSubtitleSourceFormat(value['sourceFormat']) &&
    typeof value['rawContent'] === 'string'
  );
}

/** Type guard validating a `TrickplaySubtitlesInput` payload. */
export function isTrickplaySubtitlesInput(
  value: unknown,
): value is TrickplaySubtitlesInput {
  if (!isRecord(value)) return false;
  if (!isNonEmptyString(value['tenantId']) || !isNonEmptyString(value['assetId'])) {
    return false;
  }
  if (!isProbeResultLike(value['probeResult'])) return false;
  if (value['mode'] !== undefined && !isTrickplayMode(value['mode'])) return false;

  if (value['trickplay'] !== undefined) {
    if (!isRecord(value['trickplay'])) return false;
    const outputFormat = value['trickplay']['outputFormat'];
    if (outputFormat !== undefined && !isTrickplayOutputFormat(outputFormat)) {
      return false;
    }
  }

  if (value['subtitles'] !== undefined) {
    if (!Array.isArray(value['subtitles'])) return false;
    if (!value['subtitles'].every(isSubtitleTrackInputLike)) return false;
  }

  return true;
}
