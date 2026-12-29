import crypto from 'node:crypto';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { signJwt, verifyJwt } from '#src/crypto/tokenUtils';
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

interface RefreshIndexRow {
  readonly accountId: string;
  readonly deviceId: string;
  readonly deviceClass: string;
  readonly entitlements: UserEntitlements;
}

const DEFAULT_ENTITLEMENTS: UserEntitlements = {
  isPremium: true,
  maxConcurrentStreams: 4,
  maxMaturityRating: 'TV-MA',
  countryCode: 'US',
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseMaturity(value: unknown): 'G' | 'PG' | 'PG-13' | 'TV-MA' {
  if (value === 'G' || value === 'PG' || value === 'PG-13' || value === 'TV-MA') return value;

  return 'TV-MA';
}

function normalizeEntitlements(raw: unknown, tierFallback?: string): UserEntitlements {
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

async function resolveSessionFromRefresh(store: DynamoDocumentStore, refreshToken: string): Promise<RefreshIndexRow> {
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
    entitlements: normalizeEntitlements(record['entitlements']),
  };
}

async function mintTokenPair(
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

/**
 * Issues an ES256 access token and rotating refresh token for OTT edge clients,
 * deduplicating concurrent `refresh_token` rotations via single-flight coalescing.
 */
export async function issueOttAccessTokens(
  config: SecurityPlaneConfig,
  store: DynamoDocumentStore,
  cryptoProvider: KmsCryptoProvider,
  nowEpochSec: () => number,
  body: Record<string, unknown>,
  inFlightRefreshes?: Map<string, Promise<Record<string, unknown>>>,
): Promise<Record<string, unknown>> {
  const grantType = String(body['grant_type'] || 'password');
  if (grantType === 'refresh_token') {
    const refreshToken = String(body['refresh_token'] || '');
    const existingFlight = inFlightRefreshes?.get(refreshToken);
    if (existingFlight) return existingFlight;

    const flight = (async () => {
      const session = await resolveSessionFromRefresh(store, refreshToken);
      return mintTokenPair(config, store, cryptoProvider, nowEpochSec, session);
    })();

    inFlightRefreshes?.set(refreshToken, flight);
    try {
      return await flight;
    } finally {
      inFlightRefreshes?.delete(refreshToken);
    }
  }

  const accountId = `acct-${crypto.createHash('sha256').update(String(body['username'] || 'guest')).digest('hex').slice(0, 10)}`;
  const deviceId = typeof body['device_id'] === 'string' && body['device_id'].trim()
    ? body['device_id'].trim()
    : 'dev-default';
  const deviceClass = typeof body['device_class'] === 'string' && body['device_class'].trim()
    ? body['device_class'].trim()
    : 'web';
  const tier = typeof body['subscription_tier'] === 'string' ? body['subscription_tier'] : undefined;

  return mintTokenPair(config, store, cryptoProvider, nowEpochSec, {
    accountId,
    deviceId,
    deviceClass,
    entitlements: normalizeEntitlements(body['entitlements'], tier),
  });
}

/** Verifies an OTT Bearer JWT (with KMS rotation support) and returns full verified session context, or `null`. */
export async function verifyOttBearerSession(
  config: SecurityPlaneConfig,
  cryptoProvider: KmsCryptoProvider,
  nowEpochSec: () => number,
  authHeader: string | undefined,
): Promise<OttVerifiedSession | null> {
  const token = String(authHeader || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;

  const verified = await verifyJwt(token, cryptoProvider, nowEpochSec());
  if (!verified || verified.claims['iss'] !== config.issuer || verified.claims['aud'] !== config.audience) {
    return null;
  }

  const sub = verified.claims['sub'];
  if (typeof sub !== 'string' || !sub) return null;

  return {
    accountId: sub,
    deviceId: typeof verified.claims['deviceId'] === 'string' && verified.claims['deviceId'] ? verified.claims['deviceId'] : 'dev-default',
    deviceClass: typeof verified.claims['deviceClass'] === 'string' && verified.claims['deviceClass'] ? verified.claims['deviceClass'] : 'web',
    entitlements: normalizeEntitlements(verified.claims['entitlements']),
  };
}

/** Verifies an OTT Bearer JWT and returns the authenticated `accountId`, or `null`. */
export async function verifyOttBearerToken(
  config: SecurityPlaneConfig,
  cryptoProvider: KmsCryptoProvider,
  nowEpochSec: () => number,
  authHeader: string | undefined,
): Promise<string | null> {
  const session = await verifyOttBearerSession(config, cryptoProvider, nowEpochSec, authHeader);

  return session?.accountId ?? null;
}
