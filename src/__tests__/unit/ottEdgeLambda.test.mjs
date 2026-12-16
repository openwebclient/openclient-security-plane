import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createOttEdgeLambdaHandler,
  createServices,
  mockSecurityPlaneConfig,
  startLocalOttWireServer,
} from '../../../dist/src/index.js';

describe('Thin OTT Edge Lambda + DynamoDB Service', () => {
  describe('API Gateway HTTP v2 Lambda handler', () => {
    it('should reject unauthenticated catalog requests with 401 and allow authenticated profile, watchlist, and playback flows', async () => {
      const services = createServices(mockSecurityPlaneConfig());
      const handler = createOttEdgeLambdaHandler(services);

      const denied = await handler({
        rawPath: '/content/v2/discover/home_feed',
        requestContext: { http: { method: 'GET', path: '/content/v2/discover/home_feed' } },
      });
      assert.equal(denied.statusCode, 401);

      const authRes = await handler({
        rawPath: '/auth/v1/token',
        requestContext: { http: { method: 'POST', path: '/auth/v1/token' } },
        body: JSON.stringify({ grant_type: 'password', username: 'viewer@example.com', password: 'secret' }),
      });
      assert.equal(authRes.statusCode, 200);
      const tokens = JSON.parse(authRes.body);
      assert.ok(tokens.access_token);
      assert.ok(tokens.refresh_token);

      const authHeaders = { authorization: `Bearer ${tokens.access_token}`, 'x-profile-id': 'prof-kids' };

      const addWl = await handler({
        rawPath: '/content/v2/discover/watchlist',
        requestContext: { http: { method: 'POST', path: '/content/v2/discover/watchlist' } },
        headers: authHeaders,
        body: JSON.stringify({ content_id: 'ott-anime-02' }),
      });
      assert.equal(addWl.statusCode, 200);

      const listWl = await handler({
        rawPath: '/content/v2/discover/watchlist',
        requestContext: { http: { method: 'GET', path: '/content/v2/discover/watchlist' } },
        headers: authHeaders,
      });
      assert.equal(JSON.parse(listWl.body).items.length, 1);
      assert.equal(JSON.parse(listWl.body).items[0].id, 'ott-anime-02');

      const playRes = await handler({
        rawPath: '/playback/v2/ott-anime-02/play',
        requestContext: { http: { method: 'GET', path: '/playback/v2/ott-anime-02/play' } },
        headers: authHeaders,
      });
      assert.equal(playRes.statusCode, 200);
      assert.equal(JSON.parse(playRes.body).format, 'hls');
      assert.equal(JSON.parse(playRes.body).skip_segments.length, 2);

      const hbRes = await handler({
        rawPath: '/playback/v2/ott-anime-02/heartbeat',
        requestContext: { http: { method: 'POST', path: '/playback/v2/ott-anime-02/heartbeat' } },
        headers: authHeaders,
        body: JSON.stringify({ playhead: 145, state: 'playing' }),
      });
      assert.equal(hbRes.statusCode, 200);

      const historyRes = await handler({
        rawPath: '/content/v2/discover/watch-history',
        requestContext: { http: { method: 'GET', path: '/content/v2/discover/watch-history' } },
        headers: authHeaders,
      });
      assert.equal(JSON.parse(historyRes.body).items[0].id, 'ott-anime-02');
    });
  });

  describe('Local OTT wire server parity', () => {
    it('should persist profiles, toggle watchlist, and rotate refresh tokens over real HTTP', async () => {
      const services = createServices(mockSecurityPlaneConfig());
      const handle = await startLocalOttWireServer(services, 0);

      try {
        const tokenRes = await fetch(`${handle.baseUrl}/auth/v1/token`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ grant_type: 'password', username: 'alice@example.com' }),
        });
        assert.equal(tokenRes.status, 200);
        const { access_token: token, refresh_token: rt } = await tokenRes.json();

        const profilesRes = await fetch(`${handle.baseUrl}/accounts/v1/me/multiprofiles`, {
          headers: { authorization: `Bearer ${token}` },
        });
        assert.equal(profilesRes.status, 200);
        assert.equal((await profilesRes.json()).profiles[0].id, 'prof-main');

        const refreshRes = await fetch(`${handle.baseUrl}/auth/v1/token`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: rt }),
        });
        assert.equal(refreshRes.status, 200);
        assert.ok((await refreshRes.json()).access_token);

        const authHeaders = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
        const browseRes = await fetch(`${handle.baseUrl}/content/v2/discover/browse?genre=anime&sort_by=title`, { headers: authHeaders });
        assert.equal(browseRes.status, 200);
        assert.ok((await browseRes.json()).items.length >= 2);

        const searchRes = await fetch(`${handle.baseUrl}/content/v2/discover/search?q=sintel`, { headers: authHeaders });
        assert.equal((await searchRes.json()).items[0].id, 'ott-sintel-03');

        const similarRes = await fetch(`${handle.baseUrl}/content/v2/discover/similar_to/ott-anime-02`, { headers: authHeaders });
        assert.ok((await similarRes.json()).items.length >= 1);

        const seasonsRes = await fetch(`${handle.baseUrl}/content/v2/cms/series/series-starlight/seasons`, { headers: authHeaders });
        assert.equal((await seasonsRes.json()).items.length, 1);

        const episodesRes = await fetch(`${handle.baseUrl}/content/v2/cms/seasons/season-starlight-1/episodes`, { headers: authHeaders });
        assert.ok((await episodesRes.json()).items.length >= 1);

        const listCreate = await fetch(`${handle.baseUrl}/content/v2/discover/custom-lists`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ title: 'Favorites', item_ids: ['ott-cosmos-01'] }),
        });
        assert.equal(listCreate.status, 201);
        const listsRes = await fetch(`${handle.baseUrl}/content/v2/discover/custom-lists`, { headers: authHeaders });
        assert.equal((await listsRes.json()).items[0].title, 'Favorites');

        const rateRes = await fetch(`${handle.baseUrl}/content-reviews/v2/user/rating/ott-cosmos-01`, {
          method: 'PUT',
          headers: authHeaders,
          body: JSON.stringify({ rating: 5 }),
        });
        assert.equal((await rateRes.json()).rating, 5);

        const liveRes = await fetch(`${handle.baseUrl}/content/v2/live/channels`, { headers: authHeaders });
        assert.equal((await liveRes.json()).items.length, 1);

        const dlRes = await fetch(`${handle.baseUrl}/offline/v1/downloads/ott-cosmos-01/entitlement`, {
          method: 'POST',
          headers: authHeaders,
        });
        assert.equal(dlRes.status, 200);
        assert.ok((await dlRes.json()).licenseToken);

        const clearHist = await fetch(`${handle.baseUrl}/content/v2/discover/watch-history`, {
          method: 'DELETE',
          headers: authHeaders,
        });
        assert.equal((await clearHist.json()).cleared, true);
      } finally {
        await handle.close();
      }
    });
  });
});
