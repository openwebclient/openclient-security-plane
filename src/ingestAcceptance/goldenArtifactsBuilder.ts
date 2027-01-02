import type {
  CorpusFixtureSpec,
  GoldenBifIndex,
  GoldenRungArtifact,
  GoldenSubtitleArtifact,
} from '#contracts/index';
import { MS_PER_SECOND } from '#src/constants/time';
import { sha256Hex } from '../crypto/index.ts';

export const SEGMENT_DURATION_MS = 6000;
const BIF_INTERVAL_MS = 10_000;

/** Builds deterministic HLS rung playlist and SHA-256 checksum. */
export function buildGoldenRung(
  fixtureId: string,
  durationMs: number,
  renditionId: string,
): GoldenRungArtifact {
  const segmentCount = Math.max(1, Math.ceil(durationMs / SEGMENT_DURATION_MS));
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:6',
    `#EXT-X-TARGETDURATION:${String(Math.ceil(SEGMENT_DURATION_MS / MS_PER_SECOND))}`,
    '#EXT-X-PLAYLIST-TYPE:VOD',
  ];

  for (let i = 0; i < segmentCount; i += 1) {
    lines.push(`#EXTINF:${(SEGMENT_DURATION_MS / MS_PER_SECOND).toFixed(3)},`);
    lines.push(`${fixtureId}/${renditionId}/seg_${String(i).padStart(4, '0')}.ts`);
  }

  lines.push('#EXT-X-ENDLIST');
  const playlistContent = `${lines.join('\n')}\n`;

  return {
    renditionId,
    playlistContent,
    segmentCount,
    checksumSha256: sha256Hex(playlistContent),
  };
}

/** Builds deterministic HLS master manifest for a corpus fixture specification. */
export function buildGoldenMasterManifest(spec: CorpusFixtureSpec): string {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:6'];

  for (const lang of spec.subtitleLanguages) {
    lines.push(
      `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="${lang}",LANGUAGE="${lang}",URI="subtitles/${lang}.vtt"`,
    );
  }

  for (const rung of spec.rungs) {
    const bandwidth = (rung.videoBitrateKbps + rung.audioBitrateKbps) * 1000;
    const codecs = `${rung.videoCodec},${rung.audioCodec}`;
    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${String(bandwidth)},RESOLUTION=${String(rung.width)}x${String(rung.height)},CODECS="${codecs}",SUBTITLES="subs"`,
    );
    lines.push(`${rung.renditionId}/playlist.m3u8`);
  }

  return `${lines.join('\n')}\n`;
}

/** Builds deterministic BIF trickplay index metadata and checksum. */
export function buildGoldenBifIndex(fixtureId: string, durationMs: number): GoldenBifIndex {
  const frameCount = Math.max(1, Math.floor(durationMs / BIF_INTERVAL_MS));
  const payload = JSON.stringify({
    magic: 'BIF0',
    version: 0,
    fixtureId,
    frameCount,
    intervalMs: BIF_INTERVAL_MS,
  });
  return {
    magic: 'BIF0',
    version: 0,
    frameCount,
    intervalMs: BIF_INTERVAL_MS,
    checksumSha256: sha256Hex(payload),
  };
}

/** Builds deterministic WebVTT subtitle artifacts for each requested language. */
export function buildGoldenSubtitles(
  fixtureId: string,
  languages: readonly string[],
): readonly GoldenSubtitleArtifact[] {
  return languages.map((language) => {
    const content = [
      'WEBVTT',
      '',
      '00:00:00.000 --> 00:00:04.000',
      `[${language}] ${fixtureId} opening slate`,
      '',
    ].join('\n');
    return {
      language,
      format: 'vtt',
      content,
      checksumSha256: sha256Hex(content),
    };
  });
}
