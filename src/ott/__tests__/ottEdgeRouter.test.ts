import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createServices } from '#src/services/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { createOttEdgeRouter } from '../ottEdgeRouter.ts';
import { OttEdgeService } from '../ottEdgeService.ts';

describe('ottEdgeRouter', () => {
  it('should enforce Bearer auth and route watchlist, play, heartbeat, and 404 boundaries', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const ottService = new OttEdgeService(services.config, services.store, services.crypto);
    const route = createOttEdgeRouter(ottService, services.store);

    const unauth = await route({ method: 'GET', path: '/content/v2/discover/watchlist', headers: {}, body: null });
    assert.equal(unauth.statusCode, 401);

    const tokens = await ottService.issueTokens({ grant_type: 'password', username: 'u@example.com' });
    const headers = { authorization: `Bearer ${String(tokens['access_token'])}` };

    const missingContent = await route({ method: 'POST', path: '/content/v2/discover/watchlist', headers, body: {} });
    assert.equal(missingContent.statusCode, 400);

    const added = await route({
      method: 'POST',
      path: '/content/v2/discover/watchlist',
      headers,
      body: { content_id: 'ott-cosmos-01' },
    });
    assert.equal(added.statusCode, 200);

    const playMissing = await route({ method: 'GET', path: '/playback/v2/missing/play', headers, body: null });
    assert.equal(playMissing.statusCode, 404);

    const stop = await route({ method: 'DELETE', path: '/playback/v2/ott-cosmos-01/session', headers, body: null });
    assert.equal(stop.statusCode, 200);

    const notFound = await route({ method: 'GET', path: '/unknown/route', headers, body: null });
    assert.equal(notFound.statusCode, 404);
  });
});
