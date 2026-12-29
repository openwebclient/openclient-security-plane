import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLocalKmsCryptoProvider } from '#src/crypto/kmsSigner';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { issueOttAccessTokens, verifyOttBearerSession, verifyOttBearerToken } from '../ottTokenAuth.ts';

describe('ottTokenAuth', () => {
  it('should issue and rotate OTT access tokens and verify Bearer claims', async () => {
    const cfg = mockSecurityPlaneConfig();
    const now = (): number => 1_750_000_000;
    const store = createInMemoryDynamoStore(now);
    const crypto = createLocalKmsCryptoProvider();

    const issued = await issueOttAccessTokens(cfg, store, crypto, now, {
      grant_type: 'password',
      username: 'viewer@example.com',
      device_id: 'tv-living-room',
      device_class: 'tv',
    });
    const accessToken = String(issued['access_token']);
    const refreshToken = String(issued['refresh_token']);

    const accountId = await verifyOttBearerToken(cfg, crypto, now, `Bearer ${accessToken}`);
    assert.ok(accountId && accountId.startsWith('acct-'));
    assert.equal(await verifyOttBearerToken(cfg, crypto, now, ''), null);

    const session = await verifyOttBearerSession(cfg, crypto, now, `Bearer ${accessToken}`);
    assert.equal(session?.deviceId, 'tv-living-room');
    assert.equal(session?.deviceClass, 'tv');

    const inFlight = new Map<string, Promise<Record<string, unknown>>>();
    const [r1, r2] = await Promise.all([
      issueOttAccessTokens(cfg, store, crypto, now, { grant_type: 'refresh_token', refresh_token: refreshToken }, inFlight),
      issueOttAccessTokens(cfg, store, crypto, now, { grant_type: 'refresh_token', refresh_token: refreshToken }, inFlight),
    ]);
    assert.equal(r1['account_id'], accountId);
    assert.equal(r1['refresh_token'], r2['refresh_token']);
    assert.equal(r1['access_token'], r2['access_token']);

    await assert.rejects(
      () => issueOttAccessTokens(cfg, store, crypto, now, { grant_type: 'refresh_token', refresh_token: refreshToken }, inFlight),
      /UNKNOWN_REFRESH_TOKEN/,
    );

    await assert.rejects(
      () => issueOttAccessTokens(cfg, store, crypto, now, { grant_type: 'refresh_token', refresh_token: 'bad' }),
      /INVALID_REFRESH_TOKEN/,
    );
  });
});
