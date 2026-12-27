import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createServices } from '#src/services/index';
import type { SecurityPlaneServices } from '#src/types/dependencies';
import type { HttpRequestEvent, HttpResponse } from '#src/types/event';
import { mockSecurityPlaneConfig, mockUserEntitlements } from '#src/__fixtures__/index';
import {
  approveDeviceAuthController,
  exchangeDeviceTokenController,
  getJwksController,
  rotateRefreshTokenController,
  startDeviceAuthController,
} from '../deviceAuthController.ts';

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function readData(res: HttpResponse): Record<string, unknown> {
  assert.ok(isPlainRecord(res.body.data));
  return res.body.data;
}

describe('deviceAuthController', () => {
  let services: SecurityPlaneServices;

  beforeEach(() => {
    services = createServices(mockSecurityPlaneConfig());
  });

  function makeReq(path: string, body: Record<string, unknown> | null = null) {
    const base: HttpRequestEvent = {
      method: 'POST',
      path,
      headers: {},
      query: {},
      pathParams: {},
      body,
      correlationId: 'corr-dev-ctrl',
    };
    return { ...base, dependencies: services };
  }

  it('should serve JWKS keys and default clientClass to smart-tv on start', async () => {
    const jwks = await getJwksController(makeReq('/.well-known/jwks.json'));
    assert.equal(jwks.statusCode, 200);
    assert.ok(Array.isArray(readData(jwks)['keys']));

    const badStart = await startDeviceAuthController(makeReq('/v1/device-auth/start', {}));
    assert.equal(badStart.statusCode, 400);

    const start = await startDeviceAuthController(makeReq('/v1/device-auth/start', { deviceId: 'tv-bedroom' }));
    assert.equal(start.statusCode, 201);
    assert.equal(readData(start)['clientClass'], 'smart-tv');
  });

  it('should validate approve, token exchange, and refresh rotation inputs', async () => {
    assert.equal((await approveDeviceAuthController(makeReq('/v1/device-auth/approve', { userId: 'u-1' }))).statusCode, 400);
    assert.equal((await exchangeDeviceTokenController(makeReq('/v1/device-auth/token', {}))).statusCode, 400);
    assert.equal((await rotateRefreshTokenController(makeReq('/v1/tokens/refresh', { familyId: 'f1' }))).statusCode, 400);

    const started = await services.deviceAuthService.startDeviceAuthorization('tv-ctrl', 'smart-tv', 'c1');
    const approved = await approveDeviceAuthController(
      makeReq('/v1/device-auth/approve', { userCode: started.userCode, userId: 'u-ctrl', entitlements: mockUserEntitlements() }),
    );
    assert.equal(approved.statusCode, 200);
    assert.equal(readData(approved)['status'], 'APPROVED');

    const exchanged = await exchangeDeviceTokenController(makeReq('/v1/device-auth/token', { deviceCode: started.deviceCode }));
    assert.equal(exchanged.statusCode, 200);
    const pair = readData(exchanged);
    const rotated = await rotateRefreshTokenController(
      makeReq('/v1/tokens/refresh', { familyId: pair['familyId'], refreshToken: pair['refreshToken'] }),
    );
    assert.equal(rotated.statusCode, 200);
    assert.equal(readData(rotated)['generation'], 2);
  });
});
