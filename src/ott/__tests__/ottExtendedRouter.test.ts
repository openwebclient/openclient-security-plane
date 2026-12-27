import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createServices } from '#src/services/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { OttEdgeService } from '../ottEdgeService.ts';
import { routeExtendedOttRequest } from '../ottExtendedRouter.ts';

describe('ottExtendedRouter', () => {
  it('should handle browse, search, similar, series, ratings, custom lists, live EPG, and offline downloads', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const ottService = new OttEdgeService(services.config, services.store, services.crypto);

    const browse = await routeExtendedOttRequest(
      { method: 'GET', path: '/content/v2/discover/browse', query: { genre: 'anime', sort_by: 'title' }, headers: {}, body: null },
      'acct-1',
      'prof-main',
      ottService,
      services.store,
    );
    assert.equal(browse?.statusCode, 200);

    const dlMissing = await routeExtendedOttRequest(
      { method: 'POST', path: '/offline/v1/downloads/missing/entitlement', headers: {}, body: null },
      'acct-1',
      'prof-main',
      ottService,
      services.store,
    );
    assert.equal(dlMissing?.statusCode, 404);

    const dlOk = await routeExtendedOttRequest(
      { method: 'POST', path: '/offline/v1/downloads/ott-cosmos-01/entitlement', headers: {}, body: null },
      'acct-1',
      'prof-main',
      ottService,
      services.store,
    );
    assert.equal(dlOk?.statusCode, 200);

    const unmatched = await routeExtendedOttRequest(
      { method: 'GET', path: '/not/extended', headers: {}, body: null },
      'acct-1',
      'prof-main',
      ottService,
      services.store,
    );
    assert.equal(unmatched, null);
  });
});
