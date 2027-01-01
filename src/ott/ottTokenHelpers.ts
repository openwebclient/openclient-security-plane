import crypto from 'node:crypto';
import { isMaturityRating, MATURITY_RATINGS, type MaturityRating } from '#src/constants/security';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { signJwt } from '#src/crypto/tokenUtils';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { UserEntitlements } from '#src/types/domain';
import { extractRefreshAccountId } from './ottEdgeHelpers.ts';

/** Verified OTT session identity, device context, and entitlement claims extracted from a Bearer JWT. */
export interface OttVerifiedSession {
  readonly accountId: string;
  readonly deviceId: string;
  readonly deviceClass: string;
  readonly entitlements: UserEntitlements;
}

/** Stored OTT refresh-token index payload used during single-flight rotation. */
export interface RefreshIndexRow {
  readonly accountId: string;
  readonly deviceId: string;
  readonly deviceClass: string;
  readonly entitlements: UserEntitlements;
}

const DEFAULT_ENTITLEMENTS: UserEntitlements = {
  isPremium: true,
  maxConcurrentStreams: 4,
  maxMaturityRating: MATURITY_RATINGS.TV_MA,
  countryCode: 'US',
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseMaturity(value: unknown): MaturityRating {
  return isMaturityRating(value) ? value : MATURITY_RATINGS.TV_MA;
}

export function normalizeOttEntitlements(raw: unknown, tierFallback?: string): UserEntitlements {
  const isFree = tierFallback === 'free';
  if (!isPlainRecord(raw)) {
    return isFree
      ? { ...DEFAULT_ENTITLEMENTS, isPremium: false, maxConcurrentStreams: 1 }
      : { ...DEFAULT_ENTITLEMENTS };
  }

  const isPremium = typeof raw['isPremium'] === 'boolean' ? raw['isPremium'] : !isFree;
  const maxStreams = typeof raw['maxConcurrentStreams'] === 'number' && raw['maxConcurrentStreams'] >= 1
    ? Math.floor(raw['maxConcurrentStreams'])
    : isPremium ? 4 : 1;
  const countryCode = typeof raw['countryCode'] === 'string' && raw['countryCode'].trim()
    ? raw['countryCode'].trim().toUpperCase()
    : 'US';

  return {
    isPremium,
    maxConcurrentStreams: maxStreams,
    maxMaturityRating: parseMaturity(raw['maxMaturityRating']),
    countryCode,
  };
}

export async function resolveOttSessionFromRefresh(store: DynamoDocumentStore, refreshToken: string): Promise<RefreshIndexRow> {
  if (!refreshToken.startsWith('ott-rt-')) {
    throw new Error('INVALID_REFRESH_TOKEN');
  }

  const sk = `RT#${refreshToken}`;
  const record = await store.getItem('OTT_USER#REFRESH_INDEX', sk, true);
  const accountId = extractRefreshAccountId(record);
  if (!accountId || !record) throw new Error('UNKNOWN_REFRESH_TOKEN');

  await store.deleteItem('OTT_USER#REFRESH_INDEX', sk);

  return {
    accountId,
    deviceId: typeof record['deviceId'] === 'string' && record['deviceId'] ? record['deviceId'] : 'dev-default',
    deviceClass: typeof record['deviceClass'] === 'string' && record['deviceClass'] ? record['deviceClass'] : 'web',
    entitlements: normalizeOttEntitlements(record['entitlements']),
  };
}

export async function mintOttTokenPair(
  config: SecurityPlaneConfig,
  store: DynamoDocumentStore,
  cryptoProvider: KmsCryptoProvider,
  nowEpochSec: () => number,
  session: RefreshIndexRow,
): Promise<Record<string, unknown>> {
  const now = nowEpochSec();
  const accessToken = await signJwt(
    {
      iss: config.issuer,
      aud: config.audience,
      sub: session.accountId,
      deviceId: session.deviceId,
      deviceClass: session.deviceClass,
      entitlements: session.entitlements,
      iat: now,
      exp: now + (config.accessTokenTtlSec ?? 900),
      scope: 'ott:read ott:play',
    },
    cryptoProvider,
  );

  const refreshToken = `ott-rt-${crypto.randomBytes(16).toString('hex')}`;
  await store.putItem({
    pk: 'OTT_USER#REFRESH_INDEX',
    sk: `RT#${refreshToken}`,
    accountId: session.accountId,
    deviceId: session.deviceId,
    deviceClass: session.deviceClass,
    entitlements: session.entitlements,
    refreshToken,
    ttl: now + 86_400,
  });

  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    account_id: session.accountId,
    subscription_tier: session.entitlements.isPremium ? 'premium' : 'free',
    entitlements: session.entitlements,
  };
}
