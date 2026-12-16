/** Seeded or DynamoDB-persisted OTT catalog item returned by `/content/v2/*` endpoints. */
export interface OttCatalogItem {
  readonly id: string;
  readonly title: string;
  readonly type: 'movie' | 'series' | 'episode';
  readonly description: string;
  readonly streamUrl: string;
  readonly format: 'dash' | 'hls';
  readonly audioTracks: readonly string[];
  readonly subtitleTracks: readonly string[];
  readonly skipSegments: ReadonlyArray<{ readonly label: string; readonly startSec: number; readonly endSec: number }>;
}

/** Default OTT catalog items served when no custom rows exist under DynamoDB `OTT_CATALOG#DEFAULT`. */
export const DEFAULT_OTT_CATALOG: ReadonlyArray<OttCatalogItem> = Object.freeze([
  {
    id: 'ott-cosmos-01',
    title: 'Orbital Horizon',
    type: 'movie',
    description: 'Zero-rebuild 4K HDR showcase streamed through the thin AWS OTT edge Lambda.',
    streamUrl: 'https://media.openclient.local/dash/ott-cosmos-01/manifest.mpd',
    format: 'dash',
    audioTracks: ['en-US', 'ja-JP'],
    subtitleTracks: ['off', 'en-US', 'es-419'],
    skipSegments: [{ label: 'Skip Intro', startSec: 15, endSec: 85 }],
  },
  {
    id: 'ott-anime-02',
    title: 'Starlight Chronicles Ep. 1',
    type: 'episode',
    description: 'Simulcast anime episode with dual audio and Skip Intro markers.',
    streamUrl: 'https://media.openclient.local/hls/ott-anime-02/master.m3u8',
    format: 'hls',
    audioTracks: ['ja-JP', 'en-US'],
    subtitleTracks: ['off', 'en-US', 'ja-JP'],
    skipSegments: [
      { label: 'Skip Intro', startSec: 82, endSec: 172 },
      { label: 'Skip Credits', startSec: 1320, endSec: 1410 },
    ],
  },
]);
