import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLocalKmsCryptoProvider } from '#src/crypto/kmsSigner';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { issueOttAccessTokens, verifyOttBearerToken } from '../ottTokenAuth.ts';

describe('ottTokenAuth', () => {
  it('should issue and rotate OTT access tokens and verify Bearer claims', async () => {
    const cfg = mockSecurityPlaneConfig();
    const now = (): number => 1_750_000_000;
    const store = createInMemoryDynamoStore(now);
    const crypto = createLocalKmsCryptoProvider();

    const issued = await issueOttAccessTokens(cfg, store, crypto, now, {
      grant_type: 'password',
      username: 'viewer@example.com',
    });
    const accessToken = String(issued['access_token']);
    const refreshToken = String(issued['refresh_token']);

    const accountId = await verifyOttBearerToken(cfg, crypto, now, `Bearer ${accessToken}`);
    assert.ok(accountId && accountId.startsWith('acct-'));
    assert.equal(await verifyOttBearerToken(cfg, crypto, now, ''), null);

    const rotated = await issueOttAccessTokens(cfg, store, crypto, now, {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
    assert.equal(rotated['account_id'], accountId);

    await assert.rejects(
      () => issueOttAccessTokens(cfg, store, crypto, now, { grant_type: 'refresh_token', refresh_token: 'bad' }),
      /INVALID_REFRESH_TOKEN/,
    );
  });
});
