import crypto from 'node:crypto';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { signJwt, verifyJwt } from '#src/crypto/tokenUtils';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import { extractRefreshAccountId } from './ottEdgeHelpers.ts';

async function resolveAccountFromRefresh(store: DynamoDocumentStore, refreshToken: string): Promise<string> {
  if (!refreshToken.startsWith('ott-rt-')) {
    throw new Error('INVALID_REFRESH_TOKEN');
  }

  const accountId = extractRefreshAccountId(
    await store.getItem('OTT_USER#REFRESH_INDEX', `RT#${refreshToken}`),
  );
  if (!accountId) throw new Error('UNKNOWN_REFRESH_TOKEN');

  return accountId;
}

/** Issues an ES256 access token and rotating refresh token for OTT edge clients. */
export async function issueOttAccessTokens(
  config: SecurityPlaneConfig,
  store: DynamoDocumentStore,
  cryptoProvider: KmsCryptoProvider,
  nowEpochSec: () => number,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const grantType = String(body['grant_type'] || 'password');
  const accountId = grantType === 'refresh_token'
    ? await resolveAccountFromRefresh(store, String(body['refresh_token'] || ''))
    : `acct-${crypto.createHash('sha256').update(String(body['username'] || 'guest')).digest('hex').slice(0, 10)}`;

  const now = nowEpochSec();
  const accessToken = await signJwt(
    {
      iss: config.issuer,
      aud: config.audience,
      sub: accountId,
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
    accountId,
    refreshToken,
    ttl: now + 86_400,
  });

  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    account_id: accountId,
    subscription_tier: 'premium',
  };
}

/** Verifies an OTT Bearer JWT and returns the authenticated `accountId`, or `null`. */
export async function verifyOttBearerToken(
  config: SecurityPlaneConfig,
  cryptoProvider: KmsCryptoProvider,
  nowEpochSec: () => number,
  authHeader: string | undefined,
): Promise<string | null> {
  const token = String(authHeader || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;

  const verified = await verifyJwt(token, cryptoProvider, nowEpochSec());
  if (!verified || verified.claims['iss'] !== config.issuer || verified.claims['aud'] !== config.audience) {
    return null;
  }

  const sub = verified.claims['sub'];
  return typeof sub === 'string' ? sub : null;
}
