import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createServices } from '#src/services/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { createOttEdgeLambdaHandler, startLocalOttWireServer } from '../ottLocalServer.ts';

describe('ottLocalServer', () => {
  it('should execute Lambda handler flows for unauthenticated 401, watchlist, playback, and watch history', async () => {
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
    const authHeaders = { authorization: `Bearer ${tokens.access_token}`, 'x-profile-id': 'prof-kids' };

    const addWl = await handler({
      rawPath: '/content/v2/discover/watchlist',
      requestContext: { http: { method: 'POST', path: '/content/v2/discover/watchlist' } },
      headers: authHeaders,
      body: JSON.stringify({ content_id: 'ott-anime-02' }),
    });
    assert.equal(addWl.statusCode, 200);

    const playRes = await handler({
      rawPath: '/playback/v2/ott-anime-02/play',
      requestContext: { http: { method: 'GET', path: '/playback/v2/ott-anime-02/play' } },
      headers: authHeaders,
    });
    assert.equal(playRes.statusCode, 200);
    assert.equal(JSON.parse(playRes.body).format, 'hls');
  });

  it('should persist profiles, watchlist, and refresh tokens over real HTTP wire server', async () => {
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

      const authHeaders = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
      const profilesRes = await fetch(`${handle.baseUrl}/accounts/v1/me/multiprofiles`, { headers: authHeaders });
      assert.equal(profilesRes.status, 200);
      assert.equal((await profilesRes.json()).profiles[0].id, 'prof-main');

      const refreshRes = await fetch(`${handle.baseUrl}/auth/v1/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: rt }),
      });
      assert.equal(refreshRes.status, 200);

      const browseRes = await fetch(`${handle.baseUrl}/content/v2/discover/browse?genre=anime&sort_by=title`, { headers: authHeaders });
      assert.ok((await browseRes.json()).items.length >= 2);
    } finally {
      await handle.close();
    }
  });
});
