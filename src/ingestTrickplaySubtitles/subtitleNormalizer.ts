import { CRLF_PATTERN } from '#src/constants/index';
import { INGEST_TRICKPLAY_LIMITS } from './constants.ts';
import {
  INGEST_TRICKPLAY_SUBTITLES_SCHEMA_VERSION,
  SUBTITLE_SOURCE_FORMATS,
  TRICKPLAY_SUBTITLE_ERROR_CODES,
  type NormalizedSubtitleTrack,
  type SubtitleTrackInput,
} from './contracts.ts';
import { IngestTrickplaySubtitlesError } from './IngestTrickplaySubtitlesError.ts';
import { normalizeLanguageTag } from './languageTagNormalizer.ts';

interface NormalizedCue {
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

function formatVttTimestamp(ms: number): string {
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1_000);
  const millis = ms % 1_000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function parseHmsTimestamp(raw: string): number {
  const match = raw.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{2,3})$/);
  if (!match) {
    throw new IngestTrickplaySubtitlesError({
      code: TRICKPLAY_SUBTITLE_ERROR_CODES.MALFORMED_SUBTITLE,
      message: `Invalid subtitle timestamp "${raw}".`,
    });
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const fracRaw = match[4] ?? '0';
  const millis = fracRaw.length === 2 ? Number(fracRaw) * 10 : Number(fracRaw);

  return ((hours * 60 + minutes) * 60 + seconds) * 1_000 + millis;
}

function parseSrtCues(rawContent: string): NormalizedCue[] {
  const blocks = rawContent.replace(CRLF_PATTERN, '\n').trim().split(/\n{2,}/);
  const cues: NormalizedCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((line) => line.trimEnd());
    const timingIdx = lines.findIndex((line) => line.includes('-->'));
    if (timingIdx === -1) continue;

    const timingLine = lines[timingIdx] ?? '';
    const [startRaw, endRaw] = timingLine.split('-->').map((part) => part.trim());
    if (!startRaw || !endRaw) continue;

    const startMs = parseHmsTimestamp(startRaw);
    const endMs = parseHmsTimestamp(endRaw);
    const text = lines.slice(timingIdx + 1).join('\n').trim();

    if (endMs > startMs && text.length > 0) {
      cues.push({ startMs, endMs, text });
    }
  }

  return cues;
}

function parseAssCues(rawContent: string): NormalizedCue[] {
  const lines = rawContent.replace(CRLF_PATTERN, '\n').split('\n');
  let formatColumns: string[] = ['Layer', 'Start', 'End', 'Style', 'Name', 'MarginL', 'MarginR', 'MarginV', 'Effect', 'Text'];
  const cues: NormalizedCue[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('Format:')) {
      formatColumns = trimmed.slice('Format:'.length).split(',').map((col) => col.trim());
      continue;
    }

    if (!trimmed.startsWith('Dialogue:')) continue;

    const payload = trimmed.slice('Dialogue:'.length).trim();
    const values = payload.split(',');
    const startIdx = formatColumns.indexOf('Start');
    const endIdx = formatColumns.indexOf('End');
    const textIdx = formatColumns.indexOf('Text');
    if (startIdx === -1 || endIdx === -1 || textIdx === -1) continue;

    const startMs = parseHmsTimestamp(values[startIdx] ?? '');
    const endMs = parseHmsTimestamp(values[endIdx] ?? '');
    const rawText = values.slice(textIdx).join(',');
    const text = rawText.replace(/\{[^}]*\}/g, '').replace(/\\N|\\n/g, '\n').trim();

    if (endMs > startMs && text.length > 0) {
      cues.push({ startMs, endMs, text });
    }
  }

  return cues;
}

function parseWebVttCues(rawContent: string): NormalizedCue[] {
  const normalized = rawContent.replace(CRLF_PATTERN, '\n').trim();
  if (!normalized.startsWith('WEBVTT')) {
    throw new IngestTrickplaySubtitlesError({
      code: TRICKPLAY_SUBTITLE_ERROR_CODES.MALFORMED_SUBTITLE,
      message: 'WebVTT input must start with "WEBVTT" header.',
    });
  }
  return parseSrtCues(normalized.replace(/^WEBVTT[^\n]*\n+/, ''));
}

function renderWebVtt(cues: readonly NormalizedCue[], bcp47Tag: string): string {
  const header = `WEBVTT\nKind: captions\nLanguage: ${bcp47Tag}\n`;
  const body = cues
    .map((cue, idx) => `${idx + 1}\n${formatVttTimestamp(cue.startMs)} --> ${formatVttTimestamp(cue.endMs)}\n${cue.text}`)
    .join('\n\n');
  return `${header}\n${body}\n`;
}

/** Normalizes SRT, ASS/SSA, or WebVTT subtitle tracks into deterministic WebVTT + BCP-47 tags. */
export function normalizeSubtitleTracks(
  subtitles: readonly SubtitleTrackInput[],
  outputPrefixUri: string,
): readonly NormalizedSubtitleTrack[] {
  return subtitles.map((track, idx) => {
    const byteLength = Buffer.byteLength(track.rawContent, 'utf8');
    if (byteLength === 0 || byteLength > INGEST_TRICKPLAY_LIMITS.maxSubtitleBytes) {
      throw new IngestTrickplaySubtitlesError({
        code: TRICKPLAY_SUBTITLE_ERROR_CODES.MALFORMED_SUBTITLE,
        message: `Subtitle track at index ${idx} must be between 1 and ${INGEST_TRICKPLAY_LIMITS.maxSubtitleBytes} bytes.`,
      });
    }

    const lang = normalizeLanguageTag(track.language, track.label);
    const cues =
      track.sourceFormat === SUBTITLE_SOURCE_FORMATS.SRT
        ? parseSrtCues(track.rawContent)
        : track.sourceFormat === SUBTITLE_SOURCE_FORMATS.ASS ||
            track.sourceFormat === SUBTITLE_SOURCE_FORMATS.SSA
          ? parseAssCues(track.rawContent)
          : parseWebVttCues(track.rawContent);

    if (cues.length === 0) {
      throw new IngestTrickplaySubtitlesError({
        code: TRICKPLAY_SUBTITLE_ERROR_CODES.MALFORMED_SUBTITLE,
        message: `Subtitle track "${track.trackId ?? idx}" yielded zero valid cues.`,
      });
    }

    const trackId = track.trackId?.trim() || `sub-${idx}-${lang.bcp47Tag}`;
    const vttContent = renderWebVtt(cues, lang.bcp47Tag);
    return {
      schemaVersion: INGEST_TRICKPLAY_SUBTITLES_SCHEMA_VERSION,
      trackId,
      sourceFormat: track.sourceFormat,
      targetFormat: SUBTITLE_SOURCE_FORMATS.WEBVTT,
      language: lang.baseLanguage,
      bcp47Tag: lang.bcp47Tag,
      label: lang.label,
      forced: track.forced ?? false,
      sdh: track.sdh ?? false,
      cueCount: cues.length,
      outputUri: `${outputPrefixUri}/subtitles/${trackId}.vtt`,
      vttContent,
      conversionRequired: track.sourceFormat !== SUBTITLE_SOURCE_FORMATS.WEBVTT,
    };
  });
}
