import {
  INGEST_PROBE_ERROR_CODES,
  isMediaStreamKind,
  MEDIA_STREAM_KINDS,
  type FfprobeRawStream,
  type IngestProbeHdrInfo,
  type MediaStreamInfo,
  type MediaStreamKind,
} from '#contracts/index';
import { HDR_TRANSFER_CHARACTERISTICS } from './constants.ts';
import { IngestProbeError } from './IngestProbeError.ts';

/** Parses a positive finite numeric value from an ffprobe string or number field. */
export function parsePositiveNumber(raw: string | number | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const num = typeof raw === 'number' ? raw : Number(raw);

  return Number.isFinite(num) && num > 0 ? num : undefined;
}

/** Parses rational (`"24000/1001"`) or decimal frame rate strings into a bounded number. */
export function parseFrameRate(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();

  if (trimmed.includes('/')) {
    const [numStr, denStr] = trimmed.split('/');
    const num = Number(numStr);
    const den = Number(denStr);
    if (Number.isFinite(num) && Number.isFinite(den) && num > 0 && den > 0) {
      return Number((num / den).toFixed(3));
    }

    return undefined;
  }

  const value = Number(trimmed);
  return Number.isFinite(value) && value > 0 ? Number(value.toFixed(3)) : undefined;
}

/** Normalizes ffprobe `format_name` strings (e.g., `mov,mp4,...`) to canonical container IDs. */
export function normalizeContainerFormat(formatName: string): string {
  const tokens = formatName.split(',').map((token) => token.trim().toLowerCase()).filter(Boolean);
  if (tokens.includes('mp4')) return 'mp4';
  if (tokens.includes('matroska')) return 'matroska';
  if (tokens.includes('webm')) return 'webm';
  if (tokens.includes('mov')) return 'mov';

  return tokens[0] ?? 'unknown';
}

function toStreamKind(codecType: string): MediaStreamKind {
  const normalized = codecType.trim().toLowerCase();
  if (
    isMediaStreamKind(normalized) &&
    normalized !== MEDIA_STREAM_KINDS.DATA
  ) {
    return normalized;
  }

  return MEDIA_STREAM_KINDS.DATA;
}

/** Normalizes a raw ffprobe elementary stream into a canonical `MediaStreamInfo`. */
export function normalizeStream(stream: FfprobeRawStream): MediaStreamInfo {
  const kind = toStreamKind(stream.codec_type);
  const bitrate = parsePositiveNumber(stream.bit_rate);
  const bitrateBps = bitrate !== undefined ? Math.round(bitrate) : undefined;
  const frameRate = parseFrameRate(stream.avg_frame_rate) ?? parseFrameRate(stream.r_frame_rate);
  const rawLang = stream.tags?.['language']?.trim().toLowerCase();
  const language = rawLang && rawLang.length >= 2 && rawLang.length <= 16 ? rawLang : undefined;

  if (kind === MEDIA_STREAM_KINDS.VIDEO && (stream.width === undefined || stream.height === undefined || stream.width <= 0 || stream.height <= 0)) {
    throw new IngestProbeError({
      code: INGEST_PROBE_ERROR_CODES.CORRUPT_MEDIA,
      message: `Video stream #${stream.index} has invalid dimensions (${String(stream.width)}x${String(stream.height)}).`,
    });
  }

  return {
    index: stream.index,
    kind,
    codec: stream.codec_name.trim().toLowerCase(),
    ...(bitrateBps !== undefined ? { bitrateBps } : {}),
    ...(stream.width !== undefined && stream.width > 0 ? { width: Math.round(stream.width) } : {}),
    ...(stream.height !== undefined && stream.height > 0 ? { height: Math.round(stream.height) } : {}),
    ...(frameRate !== undefined ? { frameRate } : {}),
    ...(stream.channels !== undefined && stream.channels > 0 ? { channels: Math.round(stream.channels) } : {}),
    ...(language !== undefined ? { language } : {}),
  };
}

/** Extracts HDR signaling metadata from sorted ffprobe video streams. */
export function extractHdrInfo(streams: ReadonlyArray<FfprobeRawStream>): IngestProbeHdrInfo {
  for (const stream of streams) {
    if (toStreamKind(stream.codec_type) !== MEDIA_STREAM_KINDS.VIDEO) continue;
    const transfer = stream.color_transfer?.trim().toLowerCase();
    const primaries = stream.color_primaries?.trim().toLowerCase();
    const colorSpace = stream.color_space?.trim().toLowerCase();

    const isHdr = transfer !== undefined && HDR_TRANSFER_CHARACTERISTICS.includes(transfer);
    if (isHdr || transfer || primaries || colorSpace) {
      return {
        isHdr,
        ...(transfer ? { transfer } : {}),
        ...(primaries ? { primaries } : {}),
        ...(colorSpace ? { colorSpace } : {}),
      };
    }
  }

  return { isHdr: false };
}
