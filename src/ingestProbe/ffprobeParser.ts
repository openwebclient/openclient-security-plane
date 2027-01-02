import {
  INGEST_PROBE_ERROR_CODES,
  INGEST_SCHEMA_VERSION,
  isFfprobeRawOutput,
  type IngestProbeHdrInfo,
  type IngestProbeLoudnessInfo,
  type ProbeResult,
} from '#contracts/index';
import { MS_PER_SECOND } from '#src/constants/time';
import { createHash } from 'node:crypto';
import { INGEST_PROBE_LIMITS } from './constants.ts';
import { IngestProbeError } from './IngestProbeError.ts';
import {
  extractHdrInfo,
  normalizeContainerFormat,
  normalizeStream,
  parsePositiveNumber,
} from './streamNormalizer.ts';

/** Normalized extraction output produced from raw `ffprobe` JSON. */
export interface ParsedProbeExtraction {
  readonly probeResult: ProbeResult;
  readonly hdr: IngestProbeHdrInfo;
  readonly loudness?: IngestProbeLoudnessInfo;
  readonly formatBitrateBps?: number;
}

/** Parses raw `ffprobe` JSON into a deterministic `ProbeResult`, HDR metadata, and loudness info. */
export function parseFfprobeOutput(
  rawOutput: unknown,
  assetId: string,
  nowIso: string,
  loudness?: IngestProbeLoudnessInfo,
): ParsedProbeExtraction {
  if (!isFfprobeRawOutput(rawOutput)) {
    throw new IngestProbeError({
      code: INGEST_PROBE_ERROR_CODES.MALFORMED_FFPROBE,
      message: 'ffprobeOutput must include valid format and streams arrays.',
    });
  }

  if (rawOutput.streams.length === 0 || rawOutput.streams.length > INGEST_PROBE_LIMITS.maxStreams) {
    throw new IngestProbeError({
      code: INGEST_PROBE_ERROR_CODES.CORRUPT_MEDIA,
      message: `ffprobeOutput must contain between 1 and ${INGEST_PROBE_LIMITS.maxStreams} streams.`,
    });
  }

  const durationSec = parsePositiveNumber(rawOutput.format.duration);
  const fileSizeBytes = parsePositiveNumber(rawOutput.format.size);
  if (durationSec === undefined || fileSizeBytes === undefined) {
    throw new IngestProbeError({
      code: INGEST_PROBE_ERROR_CODES.CORRUPT_MEDIA,
      message: 'ffprobeOutput format.duration and format.size must be positive numbers.',
    });
  }

  const sortedRawStreams = [...rawOutput.streams].sort((a, b) => a.index - b.index);
  const streams = sortedRawStreams.map(normalizeStream);
  const containerFormat = normalizeContainerFormat(rawOutput.format.format_name);

  const durationMs = Math.max(1, Math.round(durationSec * MS_PER_SECOND));
  const roundedSize = Math.max(1, Math.round(fileSizeBytes));
  const formatBitrate = parsePositiveNumber(rawOutput.format.bit_rate);
  const probeId = `probe-${createHash('sha256').update(`${assetId}:${containerFormat}:${durationMs}:${roundedSize}`).digest('hex').slice(0, 16)}`;

  return {
    probeResult: {
      schemaVersion: INGEST_SCHEMA_VERSION,
      assetId,
      probeId,
      containerFormat,
      durationMs,
      fileSizeBytes: roundedSize,
      streams,
      probedAt: nowIso,
    },
    hdr: extractHdrInfo(sortedRawStreams),
    ...(loudness !== undefined ? { loudness } : {}),
    ...(formatBitrate !== undefined ? { formatBitrateBps: Math.round(formatBitrate) } : {}),
  };
}
