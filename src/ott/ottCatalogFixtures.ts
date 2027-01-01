import type { MaturityRating } from '#src/constants/security';

/** Seeded or DynamoDB-persisted OTT catalog item returned by `/content/v2/*` endpoints. */
export interface OttCatalogItem {
  readonly id: string;
  readonly title: string;
  readonly type: 'movie' | 'series' | 'episode';
  readonly description: string;
  readonly genres: readonly string[];
  readonly seriesId?: string;
  readonly seasonId?: string;
  readonly streamUrl: string;
  readonly format: 'dash' | 'hls';
  readonly audioTracks: readonly string[];
  readonly subtitleTracks: readonly string[];
  readonly skipSegments: ReadonlyArray<{ readonly label: string; readonly startSec: number; readonly endSec: number }>;
  readonly requiresPremium?: boolean;
  readonly maturityRating?: MaturityRating;
  readonly allowedCountries?: readonly string[];
  readonly allowedDeviceClasses?: readonly string[];
}

/** Live TV channel fixture served by `/content/v2/live/channels`. */
export interface OttLiveChannel {
  readonly id: string;
  readonly title: string;
  readonly type: 'channel';
  readonly streamUrl: string;
}

/** Default public-domain HLS/DASH OTT catalog served when `OTT_CATALOG#DEFAULT` has no custom rows. */
export const DEFAULT_OTT_CATALOG: ReadonlyArray<OttCatalogItem> = Object.freeze([
  {
    id: 'ott-cosmos-01',
    title: 'Tears of Steel (4K Open Movie)',
    type: 'movie',
    description: 'Blender Foundation open sci-fi film streamed over live HLS via thin AWS OTT Lambda.',
    genres: ['sci-fi', 'action'],
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    format: 'hls',
    audioTracks: ['en-US', 'ja-JP'],
    subtitleTracks: ['off', 'en-US', 'es-419'],
    skipSegments: [{ label: 'Skip Intro', startSec: 15, endSec: 85 }],
  },
  {
    id: 'ott-anime-02',
    title: 'Starlight Chronicles Ep. 1',
    type: 'episode',
    description: 'Simulcast anime showcase with dual audio and Skip Intro / Credits markers.',
    genres: ['anime', 'sci-fi'],
    seriesId: 'series-starlight',
    seasonId: 'season-starlight-1',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    format: 'hls',
    audioTracks: ['ja-JP', 'en-US'],
    subtitleTracks: ['off', 'en-US', 'ja-JP'],
    skipSegments: [
      { label: 'Skip Intro', startSec: 82, endSec: 172 },
      { label: 'Skip Credits', startSec: 1320, endSec: 1410 },
    ],
  },
  {
    id: 'ott-sintel-03',
    title: 'Sintel (Open Fantasy Short)',
    type: 'movie',
    description: 'Blender Foundation fantasy short demonstrating adaptive HLS playback and browse/search.',
    genres: ['fantasy', 'anime'],
    streamUrl: 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8',
    format: 'hls',
    audioTracks: ['en-US'],
    subtitleTracks: ['off', 'en-US'],
    skipSegments: [],
  },
]);

/** Default live linear showcase channels served by `/content/v2/live/channels`. */
export const DEFAULT_OTT_LIVE_CHANNELS: ReadonlyArray<OttLiveChannel> = Object.freeze([
  {
    id: 'live-open-cinema',
    title: 'OpenClient 24/7 Open Cinema',
    type: 'channel',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
  },
]);
