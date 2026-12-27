import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createServices } from '#src/services/index';
import type { SecurityPlaneServices } from '#src/types/dependencies';
import { mockSecurityPlaneConfig, mockUserEntitlements } from '#src/__fixtures__/index';
import {
  authorizePlaybackController,
  heartbeatLeaseController,
  releaseLeaseController,
} from '../playbackLeaseController.ts';

describe('playbackLeaseController', () => {
  let services: SecurityPlaneServices;
  let accessToken: string;

  beforeEach(async () => {
    services = createServices(mockSecurityPlaneConfig());
    const start = await services.deviceAuthService.startDeviceAuthorization('tv-p', 'smart-tv', 'c1');
    await services.deviceAuthService.approveDeviceAuthorization(start.userCode, 'u-p', mockUserEntitlements(), true, 'c2');
    accessToken = (await services.deviceAuthService.exchangeDeviceCode(start.deviceCode, 'c3')).accessToken;
  });

  it('should reject missing Bearer token or missing mediaId and authorize valid playback', async () => {
    const noAuth = await authorizePlaybackController({
      method: 'POST',
      path: '/v1/playback/authorize',
      headers: {},
      query: {},
      pathParams: {},
      body: { mediaId: 'ep-1' },
      correlationId: 'c1',
      dependencies: services,
    });
    assert.equal(noAuth.statusCode, 401);

    const noMedia = await authorizePlaybackController({
      method: 'POST',
      path: '/v1/playback/authorize',
      headers: { authorization: `Bearer ${accessToken}` },
      query: {},
      pathParams: {},
      body: {},
      correlationId: 'c2',
      dependencies: services,
    });
    assert.equal(noMedia.statusCode, 400);

    const ok = await authorizePlaybackController({
      method: 'POST',
      path: '/v1/playback/authorize',
      headers: { Authorization: `Bearer ${accessToken}` },
      query: {},
      pathParams: {},
      body: { mediaId: 'ep-1', maturityRating: 'PG', allowedCountries: ['US'] },
      correlationId: 'c3',
      dependencies: services,
    });
    assert.equal(ok.statusCode, 200);
  });

  it('should validate heartbeat and release lease inputs', async () => {
    const badHb = await heartbeatLeaseController({
      method: 'POST',
      path: '/v1/playback/heartbeat',
      headers: {},
      query: {},
      pathParams: {},
      body: { userId: 'u-p' },
      correlationId: 'c4',
      dependencies: services,
    });
    assert.equal(badHb.statusCode, 400);

    const badRel = await releaseLeaseController({
      method: 'DELETE',
      path: '/v1/playback/leases/l1',
      headers: {},
      query: {},
      pathParams: { leaseId: 'l1' },
      body: null,
      correlationId: 'c5',
      dependencies: services,
    });
    assert.equal(badRel.statusCode, 400);

    const okRel = await releaseLeaseController({
      method: 'DELETE',
      path: '/v1/playback/leases/l1',
      headers: {},
      query: {},
      pathParams: { leaseId: 'l1' },
      body: { userId: 'u-p' },
      correlationId: 'c6',
      dependencies: services,
    });
    assert.equal(okRel.statusCode, 200);
  });
});
