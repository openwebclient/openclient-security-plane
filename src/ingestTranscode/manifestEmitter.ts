import {
  PACKAGING_FORMATS,
  type DrmPackagingConfig,
  type ManifestVariant,
  type PackagingFormat,
  type PublishedManifest,
  type TranscodeRenditionTarget,
} from '#contracts/index';
import { TRAILING_SLASHES_PATTERN } from '#src/constants/index';
import { INGEST_TRANSCODE_LIMITS } from './constants.ts';
import {
  INGEST_TRANSCODE_SCHEMA_VERSION,
  type AudioTrackPlan,
  type SubtitleTrackPlan,
} from './contracts.ts';

function toCodecTag(videoCodec: string, audioCodec: string): string {
  const vTag = videoCodec === 'hevc' ? 'hvc1.1.6.L120.90' : 'avc1.640028';
  const aTag = audioCodec === 'eac3' ? 'ec-3' : 'mp4a.40.2';

  return `${vTag},${aTag}`;
}

/** Builds deterministic `ManifestVariant` entries from transcode renditions. */
export function buildManifestVariants(
  outputPrefixUri: string,
  renditions: readonly TranscodeRenditionTarget[],
): readonly ManifestVariant[] {
  const base = outputPrefixUri.replace(TRAILING_SLASHES_PATTERN, '');

  return renditions.map((rendition) => ({
    variantId: rendition.renditionId,
    uri: `${base}/${rendition.renditionId}/playlist.m3u8`,
    bandwidthBps: (rendition.videoBitrateKbps + rendition.audioBitrateKbps) * 1_000,
    codecs: toCodecTag(rendition.videoCodec, rendition.audioCodec),
    resolution: `${rendition.width}x${rendition.height}`,
  }));
}

/** Emits a deterministic HLS Master Playlist (`#EXTM3U`) for CMAF/HLS playback. */
export function emitHlsMasterPlaylist(
  variants: readonly ManifestVariant[],
  audioTracks: readonly AudioTrackPlan[],
  subtitleTracks: readonly SubtitleTrackPlan[],
): string {
  const lines: string[] = ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-INDEPENDENT-SEGMENTS'];

  for (const audio of audioTracks) {
    lines.push(
      `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="${audio.trackId}",LANGUAGE="${audio.language}",DEFAULT=YES,AUTOSELECT=YES,URI="audio/${audio.trackId}.m3u8"`,
    );
  }
  for (const sub of subtitleTracks) {
    lines.push(
      `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="${sub.trackId}",LANGUAGE="${sub.language}",DEFAULT=NO,AUTOSELECT=YES,URI="subs/${sub.trackId}.m3u8"`,
    );
  }

  for (const variant of variants) {
    const resolutionPart = variant.resolution ? `,RESOLUTION=${variant.resolution}` : '';
    const audioPart = audioTracks.length > 0 ? ',AUDIO="audio"' : '';
    const subPart = subtitleTracks.length > 0 ? ',SUBTITLES="subs"' : '';
    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${variant.bandwidthBps},CODECS="${variant.codecs}"${resolutionPart}${audioPart}${subPart}`,
    );
    lines.push(variant.uri);
  }

  return `${lines.join('\n')}\n`;
}

/** Emits a deterministic DASH MPD XML document with optional ContentProtection signaling. */
export function emitDashMpdXml(params: {
  readonly durationMs: number;
  readonly segmentDurationSeconds: number;
  readonly variants: readonly ManifestVariant[];
  readonly drm: DrmPackagingConfig;
  readonly keyId: string;
}): string {
  const durationSec = Math.max(1, Math.round(params.durationMs / 1_000));
  const drmBlock = params.drm.enabled
    ? `    <ContentProtection schemeIdUri="urn:mpeg:dash:mp4protection:2011" value="cenc" cenc:default_KID="${params.keyId}" />\n`
    : '';
  const representations = params.variants
    .map((variant) => {
      const [width, height] = (variant.resolution ?? '1280x720').split('x');

      return `    <Representation id="${variant.variantId}" bandwidth="${variant.bandwidthBps}" codecs="${variant.codecs}" width="${width}" height="${height}" />`;
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" xmlns:cenc="urn:mpeg:cenc:2013" type="static" mediaPresentationDuration="PT${durationSec}S" minBufferTime="PT${params.segmentDurationSeconds}S">`,
    '  <Period id="0">',
    '    <AdaptationSet mimeType="video/mp4" segmentAlignment="true">',
    ...(drmBlock ? [drmBlock.trimEnd()] : []),
    representations,
    '    </AdaptationSet>',
    '  </Period>',
    '</MPD>',
    '',
  ].join('\n');
}

/** Builds a schema-valid `PublishedManifest` contract. */
export function buildPublishedManifest(params: {
  readonly manifestId: string;
  readonly assetId: string;
  readonly jobId: string;
  readonly profileId: string;
  readonly format: PackagingFormat;
  readonly outputPrefixUri: string;
  readonly variants: readonly ManifestVariant[];
  readonly publishedAt: string;
}): PublishedManifest {
  const base = params.outputPrefixUri.replace(TRAILING_SLASHES_PATTERN, '');
  const masterSuffix = params.format === PACKAGING_FORMATS.DASH ? 'manifest.mpd' : 'master.m3u8';

  return {
    schemaVersion: INGEST_TRANSCODE_SCHEMA_VERSION,
    manifestId: params.manifestId,
    assetId: params.assetId,
    jobId: params.jobId,
    profileId: params.profileId,
    format: params.format,
    masterManifestUri: `${base}/${masterSuffix}`,
    variants: params.variants,
    publishedAt: params.publishedAt,
    ttlSeconds: INGEST_TRANSCODE_LIMITS.defaultManifestTtlSeconds,
  };
}
