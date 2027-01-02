import crypto from 'node:crypto';
import { isMaturityRating, MATURITY_RATINGS, type MaturityRating } from '#src/constants/security';
import type { DynamoRecord } from '#src/storage/dynamoClient';
import type { OttCatalogItem } from './ottCatalogFixtures.ts';

/** Supported OTT catalog item media types. */
export const OTT_ITEM_TYPES = Object.freeze({ MOVIE: 'movie', SERIES: 'series', EPISODE: 'episode' } as const);
export type OttItemType = (typeof OTT_ITEM_TYPES)[keyof typeof OTT_ITEM_TYPES];
const OTT_ITEM_TYPE_SET: ReadonlySet<unknown> = new Set(Object.values(OTT_ITEM_TYPES));
export const isOttItemType = (value: unknown): value is OttItemType => OTT_ITEM_TYPE_SET.has(value);

/** Supported OTT streaming manifest formats. */
export const OTT_STREAM_FORMATS = Object.freeze({ HLS: 'hls', DASH: 'dash' } as const);
export type OttStreamFormat = (typeof OTT_STREAM_FORMATS)[keyof typeof OTT_STREAM_FORMATS];
const OTT_STREAM_FORMAT_SET: ReadonlySet<unknown> = new Set(Object.values(OTT_STREAM_FORMATS));
export const isOttStreamFormat = (value: unknown): value is OttStreamFormat => OTT_STREAM_FORMAT_SET.has(value);

/** Frozen cold-start defaults for normalized OTT household profiles. */
export const OTT_PROFILE_DEFAULTS = Object.freeze({
  ID_PREFIX: 'prof-',
  NAME: 'Viewer',
  MATURITY: 'TV-14',
} as const);

/** Household profile record persisted under DynamoDB `OTT_USER#<accountId>` / `PROFILE#<id>`. */
export interface OttProfileRecord {
  readonly id: string;
  readonly name: string;
  readonly maturity: string;
  readonly active?: boolean;
}

const isPlainRecord = (val: unknown): val is Record<string, unknown> =>
  typeof val === 'object' && val !== null && !Array.isArray(val);
const strOr = (rec: Record<string, unknown>, key: string, fallback: string): string =>
  typeof rec[key] === 'string' && rec[key] ? rec[key] : fallback;
const strArray = (rec: Record<string, unknown>, key: string): string[] =>
  Array.isArray(rec[key]) ? rec[key].filter((v): v is string => typeof v === 'string') : [];
const optStrArray = (rec: Record<string, unknown>, key: string): Readonly<Record<string, string[]>> =>
  Array.isArray(rec[key]) ? { [key]: strArray(rec, key) } : {};
const parseMaturity = (val: unknown): MaturityRating | undefined => (isMaturityRating(val) ? val : undefined);

/** Validates and extracts `accountId` from an `OTT_USER#REFRESH_INDEX` DynamoDB row. */
export function extractRefreshAccountId(record: DynamoRecord | null): string | null {
  return record && typeof record['accountId'] === 'string' ? record['accountId'] : null;
}

/** Validates and extracts an `OttProfileRecord` from a DynamoDB profile row. */
export function extractOttProfile(record: DynamoRecord): OttProfileRecord | null {
  const raw = record['profile'];
  if (!isPlainRecord(raw)) return null;
  const [id, name, maturity] = [raw['id'], raw['name'], raw['maturity']];
  if (typeof id !== 'string' || typeof name !== 'string' || typeof maturity !== 'string') return null;
  return { id, name, maturity, ...(typeof raw['active'] === 'boolean' ? { active: raw['active'] } : {}) };
}

/** Normalizes untrusted profile input or `OttProfileRecord` into a valid `OttProfileRecord`. */
export function normalizeOttProfileInput(raw: Record<string, unknown> | OttProfileRecord): OttProfileRecord {
  const rec: Record<string, unknown> = { ...raw };
  return {
    id: strOr(rec, 'id', `${OTT_PROFILE_DEFAULTS.ID_PREFIX}${crypto.randomBytes(4).toString('hex')}`),
    name: strOr(rec, 'name', OTT_PROFILE_DEFAULTS.NAME),
    maturity: strOr(rec, 'maturity', OTT_PROFILE_DEFAULTS.MATURITY || MATURITY_RATINGS.PG),
    active: Boolean(rec['active']),
  };
}

/** Extracts an `OttCatalogItem` from a DynamoDB `OTT_CATALOG#DEFAULT` row if valid. */
export function extractCatalogItem(record: DynamoRecord): OttCatalogItem | null {
  const item = record['item'];
  if (!isPlainRecord(item) || typeof item['id'] !== 'string' || typeof item['streamUrl'] !== 'string') return null;

  const maturityRating = parseMaturity(item['maturityRating']);
  return {
    id: item['id'],
    title: typeof item['title'] === 'string' ? item['title'] : item['id'],
    type: isOttItemType(item['type']) && item['type'] !== OTT_ITEM_TYPES.MOVIE ? item['type'] : OTT_ITEM_TYPES.MOVIE,
    description: typeof item['description'] === 'string' ? item['description'] : '',
    genres: strArray(item, 'genres'),
    ...(typeof item['seriesId'] === 'string' ? { seriesId: item['seriesId'] } : {}),
    ...(typeof item['seasonId'] === 'string' ? { seasonId: item['seasonId'] } : {}),
    streamUrl: item['streamUrl'],
    format: item['format'] === OTT_STREAM_FORMATS.DASH ? OTT_STREAM_FORMATS.DASH : OTT_STREAM_FORMATS.HLS,
    audioTracks: strArray(item, 'audioTracks'),
    subtitleTracks: strArray(item, 'subtitleTracks'),
    skipSegments: Array.isArray(item['skipSegments'])
      ? item['skipSegments'].filter(isPlainRecord).map((seg) => ({
          label: typeof seg['label'] === 'string' ? seg['label'] : '',
          startSec: typeof seg['startSec'] === 'number' ? seg['startSec'] : 0,
          endSec: typeof seg['endSec'] === 'number' ? seg['endSec'] : 0,
        }))
      : [],
    ...(typeof item['requiresPremium'] === 'boolean' ? { requiresPremium: item['requiresPremium'] } : {}),
    ...(maturityRating !== undefined ? { maturityRating } : {}),
    ...optStrArray(item, 'allowedCountries'),
    ...optStrArray(item, 'allowedDeviceClasses'),
  };
}

/** Extracts a string `itemId` from watchlist or playhead DynamoDB records. */
export const extractItemId = (record: DynamoRecord): string | null =>
  typeof record['itemId'] === 'string' ? record['itemId'] : null;