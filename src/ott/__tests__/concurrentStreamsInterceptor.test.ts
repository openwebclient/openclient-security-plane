import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BEX_CODES } from '#src/constants/security';
import { createServices } from '#src/services/index';
import { mockSecurityPlaneConfig, mockUserEntitlements } from '#src/__fixtures__/index';
import { withConcurrentStreamsLimiting } from '../concurrentStreamsInterceptor.ts';
import type { OttCatalogItem } from '../ottCatalogFixtures.ts';
import { buildOttJsonResponse } from '../ottCoreRoutes.ts';
import { OttSessionEntitlementService } from '../ottSessionEntitlementService.ts';
import type { OttVerifiedSession } from '../ottTokenAuth.ts';

const ITEM: OttCatalogItem = {
  id: 'ott-int-01',
  title: 'Interceptor Title',
  type: 'movie',
  description: 'Test',
  genres: ['sci-fi'],
  streamUrl: 'https://cdn.example.com/master.m3u8',
  format: 'hls',
  audioTracks: ['en-US'],
  subtitleTracks: ['off'],
  skipSegments: [],
  allowedCountries: ['US'],
};

describe('withConcurrentStreamsLimiting', () => {
  it('passes grant to handler and maps BEX-* policy/cap violations to 403 and 429 responses', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const entitlementService = new OttSessionEntitlementService(services.config, services.store, services.crypto);
    const session: OttVerifiedSession = {
      accountId: 'acct-int',
      deviceId: 'dev-1',
      deviceClass: 'web',
      entitlements: mockUserEntitlements({ maxConcurrentStreams: 1, countryCode: 'US' }),
    };

    const ok = await withConcurrentStreamsLimiting(
      { method: 'GET', path: '/playback/v2/ott-int-01/play', headers: {}, body: null },
      session,
      'prof-main',
      ITEM,
      entitlementService,
      async ({ grant }) => buildOttJsonResponse(200, { leaseId: grant.leaseId, active: grant.activeStreams }),
    );
    assert.equal(ok.statusCode, 200);
    assert.equal(ok.body['active'], 1);

    const geoBlocked = await withConcurrentStreamsLimiting(
      { method: 'GET', path: '/playback/v2/ott-int-01/play', headers: { 'x-geo-country': 'FR' }, body: null },
      session,
      'prof-main',
      ITEM,
      entitlementService,
      async () => buildOttJsonResponse(200, {}),
    );
    assert.equal(geoBlocked.statusCode, 403);
    assert.equal(geoBlocked.body['error'], BEX_CODES.GEO_LOCATION);

    const capped = await withConcurrentStreamsLimiting(
      { method: 'GET', path: '/playback/v2/ott-int-01/play', headers: { 'x-device-id': 'dev-2' }, body: null },
      session,
      'prof-main',
      ITEM,
      entitlementService,
      async () => buildOttJsonResponse(200, {}),
    );
    assert.equal(capped.statusCode, 429);
    assert.equal(capped.body['error'], BEX_CODES.STREAM_LIMIT_REACHED);
  });
});
