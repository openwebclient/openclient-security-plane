import {
  BIF_FORMAT_VERSION,
  BIF_HEADER_SIZE_BYTES,
  BIF_MAGIC_HEX,
  INGEST_TRICKPLAY_LIMITS,
} from './constants.ts';
import {
  INGEST_TRICKPLAY_SUBTITLES_SCHEMA_VERSION,
  TRICKPLAY_OUTPUT_FORMATS,
  TRICKPLAY_SUBTITLE_ERROR_CODES,
  type BifIndexEntry,
  type TrickplayArtifact,
  type TrickplayConfig,
  type TrickplayFrameCue,
  type TrickplayOutputFormat,
} from './contracts.ts';
import { IngestTrickplaySubtitlesError } from './IngestTrickplaySubtitlesError.ts';

function assertBoundedInt(name: string, value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new IngestTrickplaySubtitlesError({
      code: TRICKPLAY_SUBTITLE_ERROR_CODES.TRICKPLAY_CONFIG_INVALID,
      message: `${name} must be an integer between ${min} and ${max}.`,
    });
  }
  return value;
}

function formatVttTime(ms: number): string {
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1_000);
  const millis = ms % 1_000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function buildBifHeaderHex(frameCount: number, intervalSeconds: number): string {
  const header = Buffer.alloc(BIF_HEADER_SIZE_BYTES, 0);
  Buffer.from(BIF_MAGIC_HEX, 'hex').copy(header, 0);
  header.writeUInt32LE(BIF_FORMAT_VERSION, 8);
  header.writeUInt32LE(frameCount, 12);
  header.writeUInt32LE(intervalSeconds * 1_000, 16);
  return header.toString('hex');
}

function buildThumbnailVtt(cues: readonly TrickplayFrameCue[]): string {
  const lines = cues.map((cue) => {
    const start = formatVttTime(cue.startMs);
    const end = formatVttTime(cue.endMs);
    return `${start} --> ${end}\n${cue.spriteSheetUri}#xywh=${cue.x},${cue.y},${cue.width},${cue.height}`;
  });
  return `WEBVTT\n\n${lines.join('\n\n')}\n`;
}

/** Generates deterministic BIF index entries and WebVTT sprite-sheet cues. */
export function buildTrickplayArtifact(params: {
  readonly artifactId: string;
  readonly assetId: string;
  readonly probeId: string;
  readonly durationMs: number;
  readonly outputPrefixUri: string;
  readonly config?: TrickplayConfig;
  readonly createdAt: string;
}): TrickplayArtifact {
  const cfg = params.config ?? {};
  const intervalSeconds = assertBoundedInt('intervalSeconds', cfg.intervalSeconds ?? INGEST_TRICKPLAY_LIMITS.defaultIntervalSeconds, INGEST_TRICKPLAY_LIMITS.minIntervalSeconds, INGEST_TRICKPLAY_LIMITS.maxIntervalSeconds);
  const tileColumns = assertBoundedInt('tileColumns', cfg.tileColumns ?? INGEST_TRICKPLAY_LIMITS.defaultTileColumns, INGEST_TRICKPLAY_LIMITS.minTileColumns, INGEST_TRICKPLAY_LIMITS.maxTileColumns);
  const tileRows = assertBoundedInt('tileRows', cfg.tileRows ?? INGEST_TRICKPLAY_LIMITS.defaultTileRows, INGEST_TRICKPLAY_LIMITS.minTileRows, INGEST_TRICKPLAY_LIMITS.maxTileRows);

  const tileWidth = assertBoundedInt('tileWidth', cfg.tileWidth ?? INGEST_TRICKPLAY_LIMITS.defaultTileWidth, INGEST_TRICKPLAY_LIMITS.minTileWidth, INGEST_TRICKPLAY_LIMITS.maxTileWidth);
  const tileHeight = assertBoundedInt('tileHeight', cfg.tileHeight ?? INGEST_TRICKPLAY_LIMITS.defaultTileHeight, INGEST_TRICKPLAY_LIMITS.minTileHeight, INGEST_TRICKPLAY_LIMITS.maxTileHeight);
  const outputFormat: TrickplayOutputFormat = cfg.outputFormat ?? TRICKPLAY_OUTPUT_FORMATS.BOTH;

  const intervalMs = intervalSeconds * 1_000;
  const frameCount = Math.max(1, Math.ceil(params.durationMs / intervalMs));
  const tilesPerSheet = tileColumns * tileRows;
  const spriteSheetCount = Math.ceil(frameCount / tilesPerSheet);

  const frameCues: TrickplayFrameCue[] = [];
  const bifEntries: BifIndexEntry[] = [];
  const indexTableBytes = (frameCount + 1) * 8;
  let currentOffset = BIF_HEADER_SIZE_BYTES + indexTableBytes;

  for (let index = 0; index < frameCount; index += 1) {
    const startMs = index * intervalMs;
    const endMs = Math.min(params.durationMs, (index + 1) * intervalMs);
    const sheetIndex = Math.floor(index / tilesPerSheet) + 1;
    const tileInSheet = index % tilesPerSheet;

    const col = tileInSheet % tileColumns;
    const row = Math.floor(tileInSheet / tileColumns);
    const sheetName = `sprite_${String(sheetIndex).padStart(4, '0')}.jpg`;

    frameCues.push({
      index,
      startMs,
      endMs,
      spriteSheetUri: `${params.outputPrefixUri}/trickplay/${sheetName}`,
      x: col * tileWidth,
      y: row * tileHeight,
      width: tileWidth,
      height: tileHeight,
    });

    bifEntries.push({
      timestampMs: startMs,
      offsetBytes: currentOffset,
      sizeBytes: INGEST_TRICKPLAY_LIMITS.defaultSyntheticFrameBytes,
    });
    currentOffset += INGEST_TRICKPLAY_LIMITS.defaultSyntheticFrameBytes;
  }

  const includeBif = outputFormat === TRICKPLAY_OUTPUT_FORMATS.BIF || outputFormat === TRICKPLAY_OUTPUT_FORMATS.BOTH;
  const includeVtt = outputFormat === TRICKPLAY_OUTPUT_FORMATS.SPRITE_VTT || outputFormat === TRICKPLAY_OUTPUT_FORMATS.BOTH;

  return {
    schemaVersion: INGEST_TRICKPLAY_SUBTITLES_SCHEMA_VERSION,
    artifactId: params.artifactId,
    assetId: params.assetId,
    probeId: params.probeId,
    outputFormat,
    intervalSeconds,
    tileWidth,
    tileHeight,
    tileColumns,
    tileRows,
    frameCount,
    spriteSheetCount,
    ...(includeBif ? { bifUri: `${params.outputPrefixUri}/trickplay/index.bif`, bifHeaderHex: buildBifHeaderHex(frameCount, intervalSeconds) } : {}),
    bifEntries: includeBif ? bifEntries : [],
    ...(includeVtt ? { thumbnailVttUri: `${params.outputPrefixUri}/trickplay/thumbnails.vtt`, thumbnailVttContent: buildThumbnailVtt(frameCues) } : {}),
    frameCues,
    createdAt: params.createdAt,
  };
}
