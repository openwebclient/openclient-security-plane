import crypto from 'node:crypto';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { verifyJwt } from '#src/crypto/tokenUtils';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import {
  mintOttTokenPair,
  normalizeOttEntitlements,
  resolveOttSessionFromRefresh,
  type OttVerifiedSession,
} from './ottTokenHelpers.ts';

export type { OttVerifiedSession };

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
      const session = await resolveOttSessionFromRefresh(store, refreshToken);
      return mintOttTokenPair(config, store, cryptoProvider, nowEpochSec, session);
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

  return mintOttTokenPair(config, store, cryptoProvider, nowEpochSec, {
    accountId,
    deviceId,
    deviceClass,
    entitlements: normalizeOttEntitlements(body['entitlements'], tier),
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
    entitlements: normalizeOttEntitlements(verified.claims['entitlements']),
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
