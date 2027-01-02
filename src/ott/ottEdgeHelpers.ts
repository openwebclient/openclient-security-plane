import crypto from 'node:crypto';
import { isMaturityRating, type MaturityRating } from '#src/constants/security';
import type { DynamoRecord } from '#src/storage/dynamoClient';
import type { OttCatalogItem } from './ottCatalogFixtures.ts';
import {
  isOttItemType,
  OTT_ITEM_TYPES,
  OTT_PROFILE_DEFAULTS,
  OTT_STREAM_FORMATS,
} from './ottConstants.ts';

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

function readNonEmptyStr(rec: Record<string, unknown>, key: string, fallback: string): string {
  const value = rec[key];
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

function readStringArray(rec: Record<string, unknown>, key: string): string[] {
  const value = rec[key];
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === 'string');
}

function parseMaturity(val: unknown): MaturityRating | undefined {
  return isMaturityRating(val) ? val : undefined;
}

/** Validates and extracts `accountId` from an `OTT_USER#REFRESH_INDEX` DynamoDB row. */
export function extractRefreshAccountId(record: DynamoRecord | null): string | null {
  if (!record || typeof record['accountId'] !== 'string') {
    return null;
  }
  return record['accountId'];
}

/** Validates and extracts an `OttProfileRecord` from a DynamoDB profile row. */
export function extractOttProfile(record: DynamoRecord): OttProfileRecord | null {
  const raw = record['profile'];
  if (!isPlainRecord(raw)) {
    return null;
  }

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
export function normalizeOttProfileInput(
  raw: Record<string, unknown> | OttProfileRecord,
): OttProfileRecord {
  const rec: Record<string, unknown> = { ...raw };
  const defaultId = `${OTT_PROFILE_DEFAULTS.ID_PREFIX}${crypto.randomBytes(4).toString('hex')}`;
  return {
    id: readNonEmptyStr(rec, 'id', defaultId),
    name: readNonEmptyStr(rec, 'name', OTT_PROFILE_DEFAULTS.NAME),
    maturity: readNonEmptyStr(rec, 'maturity', OTT_PROFILE_DEFAULTS.MATURITY),
    active: Boolean(rec['active']),
  };
}

/** Extracts an `OttCatalogItem` from a DynamoDB `OTT_CATALOG#DEFAULT` row if valid. */
export function extractCatalogItem(record: DynamoRecord): OttCatalogItem | null {
  const item = record['item'];
  if (!isPlainRecord(item) || typeof item['id'] !== 'string' || typeof item['streamUrl'] !== 'string') {
    return null;
  }

  const maturityRating = parseMaturity(item['maturityRating']);
  const skipSegments = Array.isArray(item['skipSegments'])
    ? item['skipSegments'].filter(isPlainRecord).map((seg) => ({
        label: typeof seg['label'] === 'string' ? seg['label'] : '',
        startSec: typeof seg['startSec'] === 'number' ? seg['startSec'] : 0,
        endSec: typeof seg['endSec'] === 'number' ? seg['endSec'] : 0,
      }))
    : [];

  return {
    id: item['id'],
    title: typeof item['title'] === 'string' ? item['title'] : item['id'],
    type: isOttItemType(item['type']) ? item['type'] : OTT_ITEM_TYPES.MOVIE,
    description: typeof item['description'] === 'string' ? item['description'] : '',
    genres: readStringArray(item, 'genres'),
    ...(typeof item['seriesId'] === 'string' ? { seriesId: item['seriesId'] } : {}),
    ...(typeof item['seasonId'] === 'string' ? { seasonId: item['seasonId'] } : {}),
    streamUrl: item['streamUrl'],
    format:
      item['format'] === OTT_STREAM_FORMATS.DASH
        ? OTT_STREAM_FORMATS.DASH
        : OTT_STREAM_FORMATS.HLS,
    audioTracks: readStringArray(item, 'audioTracks'),
    subtitleTracks: readStringArray(item, 'subtitleTracks'),
    skipSegments,
    ...(typeof item['requiresPremium'] === 'boolean'
      ? { requiresPremium: item['requiresPremium'] }
      : {}),
    ...(maturityRating !== undefined ? { maturityRating } : {}),
    ...(Array.isArray(item['allowedCountries'])
      ? { allowedCountries: readStringArray(item, 'allowedCountries') }
      : {}),
    ...(Array.isArray(item['allowedDeviceClasses'])
      ? { allowedDeviceClasses: readStringArray(item, 'allowedDeviceClasses') }
      : {}),
  };
}

/** Extracts a string `itemId` from watchlist or playhead DynamoDB records. */
export function extractItemId(record: DynamoRecord): string | null {
  return typeof record['itemId'] === 'string' ? record['itemId'] : null;
}
