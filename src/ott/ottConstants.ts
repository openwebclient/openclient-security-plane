/** Supported OTT catalog item media types. */
export const OTT_ITEM_TYPES = Object.freeze({
  MOVIE: 'movie',
  SERIES: 'series',
  EPISODE: 'episode',
} as const);

export type OttItemType = (typeof OTT_ITEM_TYPES)[keyof typeof OTT_ITEM_TYPES];

const OTT_ITEM_TYPE_SET: ReadonlySet<unknown> = new Set(Object.values(OTT_ITEM_TYPES));

export const isOttItemType = (value: unknown): value is OttItemType =>
  OTT_ITEM_TYPE_SET.has(value);

/** Supported OTT streaming manifest formats. */
export const OTT_STREAM_FORMATS = Object.freeze({
  HLS: 'hls',
  DASH: 'dash',
} as const);

export type OttStreamFormat = (typeof OTT_STREAM_FORMATS)[keyof typeof OTT_STREAM_FORMATS];

/** Frozen cold-start defaults for normalized OTT household profiles. */
export const OTT_PROFILE_DEFAULTS = Object.freeze({
  ID_PREFIX: 'prof-',
  NAME: 'Viewer',
  MATURITY: 'TV-14',
} as const);
