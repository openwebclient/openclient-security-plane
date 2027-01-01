import crypto from 'node:crypto';
import { isMaturityRating, type MaturityRating } from '#src/constants/security';
import type { DynamoRecord } from '#src/storage/dynamoClient';
import type { OttCatalogItem } from './ottCatalogFixtures.ts';

/** Household profile record persisted under DynamoDB `OTT_USER#<accountId>` / `PROFILE#<id>`. */
export interface OttProfileRecord {
  readonly id: string;
  readonly name: string;
  readonly maturity: string;
  readonly active?: boolean;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/** Validates and extracts `accountId` from an `OTT_USER#REFRESH_INDEX` DynamoDB row. */
export function extractRefreshAccountId(record: DynamoRecord | null): string | null {
  if (!record || typeof record['accountId'] !== 'string') return null;

  return record['accountId'];
}

/** Validates and extracts an `OttProfileRecord` from a DynamoDB profile row. */
export function extractOttProfile(record: DynamoRecord): OttProfileRecord | null {
  const raw = record['profile'];
  if (!isPlainRecord(raw)) return null;

  const id = raw['id'];
  const name = raw['name'];
  const maturity = raw['maturity'];
  if (typeof id !== 'string' || typeof name !== 'string' || typeof maturity !== 'string') {
    return null;
  }

  return {
    id,
    name,
    maturity,
    ...(typeof raw['active'] === 'boolean' ? { active: raw['active'] } : {}),
  };
}

/** Normalizes untrusted profile input or `OttProfileRecord` into a valid `OttProfileRecord`. */
export function normalizeOttProfileInput(raw: Record<string, unknown> | OttProfileRecord): OttProfileRecord {
  const rec: Record<string, unknown> = { ...raw };
  const id = typeof rec['id'] === 'string' && rec['id'] ? rec['id'] : `prof-${crypto.randomBytes(4).toString('hex')}`;
  const name = typeof rec['name'] === 'string' && rec['name'] ? rec['name'] : 'Viewer';
  const maturity = typeof rec['maturity'] === 'string' && rec['maturity'] ? rec['maturity'] : 'TV-14';

  return { id, name, maturity, active: Boolean(rec['active']) };
}

function parseMaturity(val: unknown): MaturityRating | undefined {
  return isMaturityRating(val) ? val : undefined;
}

/** Extracts an `OttCatalogItem` from a DynamoDB `OTT_CATALOG#DEFAULT` row if valid. */
export function extractCatalogItem(record: DynamoRecord): OttCatalogItem | null {
  const item = record['item'];
  if (!isPlainRecord(item) || typeof item['id'] !== 'string' || typeof item['streamUrl'] !== 'string') {
    return null;
  }

  const maturityRating = parseMaturity(item['maturityRating']);

  return {
    id: item['id'],
    title: typeof item['title'] === 'string' ? item['title'] : item['id'],
    type: item['type'] === 'series' || item['type'] === 'episode' ? item['type'] : 'movie',
    description: typeof item['description'] === 'string' ? item['description'] : '',
    genres: Array.isArray(item['genres']) ? item['genres'].filter((g): g is string => typeof g === 'string') : [],
    ...(typeof item['seriesId'] === 'string' ? { seriesId: item['seriesId'] } : {}),
    ...(typeof item['seasonId'] === 'string' ? { seasonId: item['seasonId'] } : {}),
    streamUrl: item['streamUrl'],
    format: item['format'] === 'dash' ? 'dash' : 'hls',
    audioTracks: Array.isArray(item['audioTracks']) ? item['audioTracks'].filter((t): t is string => typeof t === 'string') : [],
    subtitleTracks: Array.isArray(item['subtitleTracks']) ? item['subtitleTracks'].filter((t): t is string => typeof t === 'string') : [],
    skipSegments: Array.isArray(item['skipSegments'])
      ? item['skipSegments'].filter(isPlainRecord).map((seg) => ({
          label: typeof seg['label'] === 'string' ? seg['label'] : '',
          startSec: typeof seg['startSec'] === 'number' ? seg['startSec'] : 0,
          endSec: typeof seg['endSec'] === 'number' ? seg['endSec'] : 0,
        }))
      : [],
    ...(typeof item['requiresPremium'] === 'boolean' ? { requiresPremium: item['requiresPremium'] } : {}),
    ...(maturityRating !== undefined ? { maturityRating } : {}),
    ...(Array.isArray(item['allowedCountries'])
      ? { allowedCountries: item['allowedCountries'].filter((c): c is string => typeof c === 'string') }
      : {}),
    ...(Array.isArray(item['allowedDeviceClasses'])
      ? { allowedDeviceClasses: item['allowedDeviceClasses'].filter((d): d is string => typeof d === 'string') }
      : {}),
  };
}

/** Extracts a string `itemId` from watchlist or playhead DynamoDB records. */
export function extractItemId(record: DynamoRecord): string | null {
  return typeof record['itemId'] === 'string' ? record['itemId'] : null;
}
