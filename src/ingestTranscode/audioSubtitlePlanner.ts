import { MEDIA_STREAM_KINDS, type MediaStreamInfo } from '#contracts/index';
import {
  SUBTITLE_TARGET_FORMATS,
  type AudioTrackPlan,
  type SubtitleTargetFormat,
  type SubtitleTrackPlan,
} from './contracts.ts';

function normalizeLanguage(language?: string): string {
  const trimmed = language?.trim().toLowerCase();

  return trimmed && trimmed.length > 0 ? trimmed : 'und';
}

/**
 * Plans deterministic audio track outputs (AAC stereo + EC-3 surround when >= 6 channels).
 */
export function planAudioTracks(streams: readonly MediaStreamInfo[]): readonly AudioTrackPlan[] {
  const audioStreams = streams
    .filter((stream) => stream.kind === MEDIA_STREAM_KINDS.AUDIO)
    .slice()
    .sort((left, right) => left.index - right.index);

  const plans: AudioTrackPlan[] = [];
  for (const stream of audioStreams) {
    const channels = stream.channels ?? 2;
    const language = normalizeLanguage(stream.language);
    plans.push({
      trackId: `audio-${stream.index}-aac-stereo-${language}`,
      sourceIndex: stream.index,
      codec: 'aac',
      channels: 2,
      bitrateKbps: 128,
      language,
    });

    if (channels >= 6) {
      plans.push({
        trackId: `audio-${stream.index}-eac3-surround-${language}`,
        sourceIndex: stream.index,
        codec: 'eac3',
        channels: 6,
        bitrateKbps: 384,
        language,
      });
    }
  }

  return plans;
}

/**
 * Plans deterministic subtitle/caption conversion tracks (WebVTT or TTML).
 */
export function planSubtitleTracks(
  streams: readonly MediaStreamInfo[],
  targetFormat: SubtitleTargetFormat = SUBTITLE_TARGET_FORMATS.WEBVTT,
): readonly SubtitleTrackPlan[] {
  const subtitleStreams = streams
    .filter((stream) => stream.kind === MEDIA_STREAM_KINDS.SUBTITLE)
    .slice()
    .sort((left, right) => left.index - right.index);

  return subtitleStreams.map((stream) => {
    const sourceCodec = stream.codec.trim().toLowerCase();
    const language = normalizeLanguage(stream.language);

    return {
      trackId: `sub-${stream.index}-${targetFormat}-${language}`,
      sourceIndex: stream.index,
      sourceCodec,
      targetFormat,
      language,
      conversionRequired: sourceCodec !== targetFormat,
    };
  });
}
