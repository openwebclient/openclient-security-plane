import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createServices } from '#src/services/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { buildOttJsonResponse, routeOttAuthRequest, routeOttProfileAndCatalog } from '../ottCoreRoutes.ts';
import { OttEdgeService } from '../ottEdgeService.ts';

describe('ottCoreRoutes', () => {
  it('should handle auth device/token/revoke routes and build cache-control: no-store JSON responses', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const ottService = new OttEdgeService(services.config, services.store, services.crypto);

    const raw = buildOttJsonResponse(200, { ok: true });
    assert.equal(raw.headers['cache-control'], 'no-store');

    const device = await routeOttAuthRequest('POST', '/auth/v1/device/code', {}, ottService);
    assert.equal(device?.statusCode, 200);
    assert.ok(typeof device?.body['user_code'] === 'string');

    const badGrant = await routeOttAuthRequest('POST', '/auth/v1/token', { grant_type: 'refresh_token', refresh_token: 'bad' }, ottService);
    assert.equal(badGrant?.statusCode, 401);

    const revoked = await routeOttAuthRequest('POST', '/auth/v1/revoke', {}, ottService);
    assert.equal(revoked?.statusCode, 200);
  });

  it('should serve household profiles, home feed, and catalog object routes', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const ottService = new OttEdgeService(services.config, services.store, services.crypto);

    const feed = await routeOttProfileAndCatalog(
      { method: 'GET', path: '/content/v2/discover/home_feed', headers: {}, body: null },
      'acct-1',
      'prof-main',
      ottService,
    );
    assert.equal(feed?.statusCode, 200);
    assert.ok(feed?.body['hero']);

    const missing = await routeOttProfileAndCatalog(
      { method: 'GET', path: '/content/v2/cms/objects/missing-id', headers: {}, body: null },
      'acct-1',
      'prof-main',
      ottService,
    );
    assert.equal(missing?.statusCode, 404);
  });
});
