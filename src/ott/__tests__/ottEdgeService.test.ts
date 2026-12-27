import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createServices } from '#src/services/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { OttEdgeService } from '../ottEdgeService.ts';

describe('OttEdgeService', () => {
  it('should issue and rotate tokens, verify Bearer JWTs, and persist profiles, watchlist, and playheads', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const sut = new OttEdgeService(services.config, services.store, services.crypto);

    const issued = await sut.issueTokens({ grant_type: 'password', username: 'alice@example.com' });
    const accessToken = String(issued['access_token']);
    const refreshToken = String(issued['refresh_token']);

    const accountId = await sut.verifyBearer(`Bearer ${accessToken}`);
    assert.ok(accountId && accountId.startsWith('acct-'));
    assert.equal(await sut.verifyBearer(''), null);

    const rotated = await sut.issueTokens({ grant_type: 'refresh_token', refresh_token: refreshToken });
    assert.equal(rotated['account_id'], accountId);

    const profiles = await sut.listProfiles(accountId);
    assert.equal(profiles[0]?.id, 'prof-main');

    await sut.setWatchlistItem(accountId, 'prof-main', 'ott-cosmos-01', true);
    assert.equal((await sut.listWatchlist(accountId, 'prof-main')).length, 1);
    await sut.setWatchlistItem(accountId, 'prof-main', 'ott-cosmos-01', false);
    assert.equal((await sut.listWatchlist(accountId, 'prof-main')).length, 0);

    await sut.recordPlayhead(accountId, 'prof-main', 'ott-anime-02', 120, 'playing');
    assert.equal((await sut.listWatchHistory(accountId, 'prof-main'))[0]?.id, 'ott-anime-02');
  });
});
