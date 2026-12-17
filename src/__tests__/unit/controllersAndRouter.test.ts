import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type {
  DeviceAuthorizationRecord,
  HttpRequestEvent,
  HttpResponse,
  PlaybackAuthorizationGrant,
  SecurityPlaneServices,
  UserEntitlements,
} from '../../../dist/src/index.js';
import {
  BEX_CODES,
  composePipeline,
  createSecurityPlaneRouter,
  createServices,
  errorEnvelopeMiddleware,
  handleTtlRefreshStreamController,
  mockSecurityPlaneConfig,
  mockUserEntitlements,
} from '../../../dist/src/index.js';

function makeEvent(method: string, path: string, overrides: Partial<HttpRequestEvent> = {}): HttpRequestEvent {
  return {
    method,
    path,
    headers: {},
    query: {},
    pathParams: {},
    body: null,
    correlationId: 'corr-router-test',
    ...overrides,
  };
}

function expectData<T extends object = Record<string, unknown>>(res: HttpResponse): T {
  assert.ok(res.body.data !== null && typeof res.body.data === 'object');
  return res.body.data as T;
}

async function mintAccessToken(
  services: SecurityPlaneServices,
  deviceId: string,
  userId: string,
  entitlementOverrides: Partial<UserEntitlements> = {},
): Promise<string> {
  const start = await services.deviceAuthService.startDeviceAuthorization(deviceId, 'smart-tv', 'corr-mint-1');
  await services.deviceAuthService.approveDeviceAuthorization(
    start.userCode,
    userId,
    mockUserEntitlements(entitlementOverrides),
    true,
    'corr-mint-2',
  );
  const pair = await services.deviceAuthService.exchangeDeviceCode(start.deviceCode, 'corr-mint-3');

  return pair.accessToken;
}

describe('SecurityPlaneRouter & HTTP Controllers', () => {
  let sut: (event: HttpRequestEvent) => Promise<HttpResponse>;
  let services: SecurityPlaneServices;
  let nowSec: number;

  beforeEach(() => {
    nowSec = 1_750_300_000;
    services = createServices(mockSecurityPlaneConfig(), {
      nowEpochSec: () => nowSec,
    });
    sut = createSecurityPlaneRouter(services);
  });

  describe('health check and unmatched routes', () => {
    it('should return 200 healthy status on GET /healthz', async () => {
      const res = await sut(makeEvent('GET', '/healthz'));

      assert.equal(res.statusCode, 200);
      assert.equal(res.headers['cache-control'], 'no-store');
      assert.equal(res.body.type, 'Success');
      assert.deepEqual(res.body.data, { status: 'healthy' });
    });

    it('should return 404 Not Found when no route matches method and path', async () => {
      const res = await sut(makeEvent('GET', '/v1/non-existent'));

      assert.equal(res.statusCode, 404);
      assert.equal(res.headers['cache-control'], 'no-store');
      assert.equal(res.body.type, 'Not Found');
      assert.match(res.body.message, /GET \/v1\/non-existent/);
    });
  });

  describe('POST /v1/device-auth/start', () => {
    it('should reject missing deviceId with 400 Invalid Request', async () => {
      const res = await sut(makeEvent('POST', '/v1/device-auth/start', { body: { clientClass: 'smart-tv' } }));

      assert.equal(res.statusCode, 400);
      assert.equal(res.body.type, 'Invalid Request');
      assert.match(res.body.message, /deviceId/);
    });

    it('should default clientClass to smart-tv when omitted', async () => {
      const res = await sut(makeEvent('POST', '/v1/device-auth/start', { body: { deviceId: 'tv-bedroom' } }));

      assert.equal(res.statusCode, 201);
      const data = expectData<DeviceAuthorizationRecord>(res);
      assert.equal(data.deviceId, 'tv-bedroom');
      assert.equal(data.clientClass, 'smart-tv');
    });
  });

  describe('POST /v1/device-auth/approve', () => {
    it('should reject missing userCode with 400 Invalid Request', async () => {
      const res = await sut(makeEvent('POST', '/v1/device-auth/approve', { body: { userId: 'user-1' } }));

      assert.equal(res.statusCode, 400);
      assert.equal(res.body.type, 'Invalid Request');
    });

    it('should reject missing userId with 400 Invalid Request', async () => {
      const res = await sut(makeEvent('POST', '/v1/device-auth/approve', { body: { userCode: 'ABC-123' } }));

      assert.equal(res.statusCode, 400);
      assert.equal(res.body.type, 'Invalid Request');
    });

    it('should return 404 DEVICE_CODE_NOT_FOUND when userCode is unknown', async () => {
      const res = await sut(
        makeEvent('POST', '/v1/device-auth/approve', {
          body: { userCode: 'ZZZ-999', userId: 'user-1' },
        }),
      );

      assert.equal(res.statusCode, 404);
      assert.equal(expectData(res).errorCode, 'DEVICE_CODE_NOT_FOUND');
    });

    it('should apply default entitlements when entitlements are omitted', async () => {
      const start = await sut(makeEvent('POST', '/v1/device-auth/start', { body: { deviceId: 'tv-default-ent' } }));
      const startData = expectData<DeviceAuthorizationRecord>(start);
      const res = await sut(
        makeEvent('POST', '/v1/device-auth/approve', {
          body: { userCode: startData.userCode, userId: 'user-default' },
        }),
      );

      assert.equal(res.statusCode, 200);
      const resData = expectData<DeviceAuthorizationRecord>(res);
      assert.equal(resData.status, 'APPROVED');
      assert.deepEqual(resData.entitlements, {
        isPremium: false,
        maxConcurrentStreams: 1,
        maxMaturityRating: 'TV-MA',
        countryCode: 'US',
      });
    });

    it('should mark activation DENIED when approve is false', async () => {
      const start = await sut(makeEvent('POST', '/v1/device-auth/start', { body: { deviceId: 'tv-deny' } }));
      const startData = expectData<DeviceAuthorizationRecord>(start);
      const res = await sut(
        makeEvent('POST', '/v1/device-auth/approve', {
          body: { userCode: startData.userCode, userId: 'user-deny', approve: false },
        }),
      );

      assert.equal(res.statusCode, 200);
      assert.equal(expectData<DeviceAuthorizationRecord>(res).status, 'DENIED');
    });
  });

  describe('POST /v1/device-auth/token', () => {
    it('should reject missing deviceCode with 400 Invalid Request', async () => {
      const res = await sut(makeEvent('POST', '/v1/device-auth/token', { body: {} }));

      assert.equal(res.statusCode, 400);
      assert.equal(res.body.type, 'Invalid Request');
      assert.match(res.body.message, /deviceCode/);
    });

    it('should map pending authorization to 428 AUTHORIZATION_PENDING', async () => {
      const start = await sut(makeEvent('POST', '/v1/device-auth/start', { body: { deviceId: 'tv-pending' } }));
      const startData = expectData<DeviceAuthorizationRecord>(start);
      const res = await sut(
        makeEvent('POST', '/v1/device-auth/token', { body: { deviceCode: startData.deviceCode } }),
      );

      assert.equal(res.statusCode, 428);
      assert.equal(expectData(res).errorCode, 'AUTHORIZATION_PENDING');
    });
  });

  describe('POST /v1/tokens/refresh', () => {
    it('should reject missing familyId or refreshToken with 400 Invalid Request', async () => {
      const missingFamily = await sut(makeEvent('POST', '/v1/tokens/refresh', { body: { refreshToken: 'rt-only' } }));
      const missingToken = await sut(makeEvent('POST', '/v1/tokens/refresh', { body: { familyId: 'fam-only' } }));

      assert.equal(missingFamily.statusCode, 400);
      assert.equal(missingToken.statusCode, 400);
    });

    it('should return 401 INVALID_REFRESH_TOKEN when refreshToken signature does not match active token', async () => {
      const start = await services.deviceAuthService.startDeviceAuthorization('tv-sig', 'smart-tv', 'c1');
      await services.deviceAuthService.approveDeviceAuthorization(
        start.userCode,
        'user-sig',
        mockUserEntitlements(),
        true,
        'c2',
      );
      const issued = await services.deviceAuthService.exchangeDeviceCode(start.deviceCode, 'c3');

      const res = await sut(
        makeEvent('POST', '/v1/tokens/refresh', {
          body: { familyId: issued.familyId, refreshToken: 'tampered-refresh-token' },
        }),
      );

      assert.equal(res.statusCode, 401);
      assert.equal(expectData(res).errorCode, 'INVALID_REFRESH_TOKEN');
      assert.match(res.body.message, /signature mismatch/i);
    });

    it('should return 401 INVALID_REFRESH_TOKEN when token family does not exist', async () => {
      const res = await sut(
        makeEvent('POST', '/v1/tokens/refresh', {
          body: { familyId: 'unknown-family', refreshToken: 'some-token' },
        }),
      );

      assert.equal(res.statusCode, 401);
      assert.equal(expectData(res).errorCode, 'INVALID_REFRESH_TOKEN');
    });
  });

  describe('POST /v1/playback/authorize', () => {
    it('should reject missing Authorization Bearer header with 401 Unauthorized', async () => {
      const res = await sut(makeEvent('POST', '/v1/playback/authorize', { body: { mediaId: 'ep-1' } }));

      assert.equal(res.statusCode, 401);
      assert.equal(res.body.type, 'Unauthorized');
    });

    it('should reject non-Bearer Authorization scheme with 401 Unauthorized', async () => {
      const res = await sut(
        makeEvent('POST', '/v1/playback/authorize', {
          headers: { Authorization: 'Basic dXNlcjpwYXNz' },
          body: { mediaId: 'ep-1' },
        }),
      );

      assert.equal(res.statusCode, 401);
      assert.equal(res.body.type, 'Unauthorized');
    });

    it('should reject missing mediaId with 400 Invalid Request', async () => {
      const accessToken = await mintAccessToken(services, 'tv-media', 'user-media');
      const res = await sut(
        makeEvent('POST', '/v1/playback/authorize', {
          headers: { authorization: `Bearer ${accessToken}` },
          body: {},
        }),
      );

      assert.equal(res.statusCode, 400);
      assert.equal(res.body.type, 'Invalid Request');
      assert.match(res.body.message, /mediaId/);
    });

    it('should reject invalid JWT with 401 INVALID_ACCESS_TOKEN', async () => {
      const res = await sut(
        makeEvent('POST', '/v1/playback/authorize', {
          headers: { authorization: 'Bearer not-a-valid-jwt' },
          body: { mediaId: 'ep-1' },
        }),
      );

      assert.equal(res.statusCode, 401);
      assert.equal(expectData(res).errorCode, 'INVALID_ACCESS_TOKEN');
    });

    it('should reject expired JWT with 401 INVALID_ACCESS_TOKEN', async () => {
      const accessToken = await mintAccessToken(services, 'tv-exp', 'user-exp');
      nowSec += 1200;

      const res = await sut(
        makeEvent('POST', '/v1/playback/authorize', {
          headers: { authorization: `Bearer ${accessToken}` },
          body: { mediaId: 'ep-1' },
        }),
      );

      assert.equal(res.statusCode, 401);
      assert.equal(expectData(res).errorCode, 'INVALID_ACCESS_TOKEN');
    });

    it('should enforce allowedCountries and maturityRating forwarded from request body', async () => {
      const accessToken = await mintAccessToken(services, 'tv-geo', 'user-geo', { countryCode: 'CA' });
      const res = await sut(
        makeEvent('POST', '/v1/playback/authorize', {
          headers: { Authorization: `Bearer ${accessToken}` },
          body: { mediaId: 'ep-geo', maturityRating: 'PG', allowedCountries: ['US'] },
        }),
      );

      assert.equal(res.statusCode, 403);
      assert.equal(expectData(res).errorCode, BEX_CODES.GEO_LOCATION);
    });
  });

  describe('POST /v1/playback/heartbeat', () => {
    it('should reject missing userId or leaseId with 400 Invalid Request', async () => {
      const missingLease = await sut(makeEvent('POST', '/v1/playback/heartbeat', { body: { userId: 'user-1' } }));
      const missingUser = await sut(makeEvent('POST', '/v1/playback/heartbeat', { body: { leaseId: 'lease-1' } }));

      assert.equal(missingLease.statusCode, 400);
      assert.equal(missingUser.statusCode, 400);
    });

    it('should return 404 LEASE_NOT_FOUND when lease does not exist', async () => {
      const res = await sut(
        makeEvent('POST', '/v1/playback/heartbeat', {
          body: { userId: 'user-1', leaseId: 'missing-lease' },
        }),
      );

      assert.equal(res.statusCode, 404);
      assert.equal(expectData(res).errorCode, 'LEASE_NOT_FOUND');
    });

    it('should extend active lease TTL and return updated expiry timestamp', async () => {
      const accessToken = await mintAccessToken(services, 'tv-hb', 'user-hb');
      const auth = await sut(
        makeEvent('POST', '/v1/playback/authorize', {
          headers: { authorization: `Bearer ${accessToken}` },
          body: { mediaId: 'ep-hb' },
        }),
      );
      const authData = expectData<PlaybackAuthorizationGrant>(auth);
      nowSec += 60;

      const hb = await sut(
        makeEvent('POST', '/v1/playback/heartbeat', {
          body: { userId: 'user-hb', leaseId: authData.leaseId },
        }),
      );

      assert.equal(hb.statusCode, 200);
      const hbData = expectData<{ leaseId: string; expiresAtEpochSec: number }>(hb);
      assert.equal(hbData.leaseId, authData.leaseId);
      assert.equal(hbData.expiresAtEpochSec, nowSec + services.config.leaseTtlSec);
    });
  });

  describe('DELETE /v1/playback/leases/:leaseId', () => {
    it('should reject missing userId with 400 Invalid Request', async () => {
      const res = await sut(makeEvent('DELETE', '/v1/playback/leases/lease-123'));

      assert.equal(res.statusCode, 400);
      assert.equal(res.body.type, 'Invalid Request');
    });

    it('should accept userId from request body when query parameter is omitted', async () => {
      const res = await sut(
        makeEvent('DELETE', '/v1/playback/leases/lease-body-1', {
          body: { userId: 'user-body-1' },
        }),
      );

      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body.data, { leaseId: 'lease-body-1', released: true });
    });
  });

  describe('PUT /v1/vault/tokens/:provider & GET /v1/vault/tokens/:provider/status', () => {
    it('should reject missing or non-positive required fields on PUT with 400 Invalid Request', async () => {
      const missingTokens = await sut(
        makeEvent('PUT', '/v1/vault/tokens/discord', {
          body: { userId: 'user-1', expiresAtEpochSec: nowSec + 3600 },
        }),
      );
      const invalidExpiry = await sut(
        makeEvent('PUT', '/v1/vault/tokens/discord', {
          body: { userId: 'user-1', accessToken: 'at', refreshToken: 'rt', expiresAtEpochSec: 0 },
        }),
      );

      assert.equal(missingTokens.statusCode, 400);
      assert.equal(invalidExpiry.statusCode, 400);
    });

    it('should default scope to presence:write when scope is omitted on PUT', async () => {
      const res = await sut(
        makeEvent('PUT', '/v1/vault/tokens/discord', {
          body: {
            userId: 'user-scope',
            accessToken: 'at-secret',
            refreshToken: 'rt-secret',
            expiresAtEpochSec: nowSec + 3600,
          },
        }),
      );

      assert.equal(res.statusCode, 201);
      const data = expectData<{ connected: boolean; scope: string }>(res);
      assert.equal(data.connected, true);
      assert.equal(data.scope, 'presence:write');
    });

    it('should reject missing userId on status lookup with 400 Invalid Request', async () => {
      const res = await sut(makeEvent('GET', '/v1/vault/tokens/discord/status'));

      assert.equal(res.statusCode, 400);
      assert.equal(res.body.type, 'Invalid Request');
    });

    it('should return connected: false when provider has no stored credential', async () => {
      const res = await sut(
        makeEvent('GET', '/v1/vault/tokens/unknown-provider/status', {
          query: { userId: 'user-no-vault' },
        }),
      );

      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body.data, { connected: false, provider: 'unknown-provider' });
    });
  });

  describe('errorEnvelopeMiddleware 5xx isolation', () => {
    it('should rethrow unexpected non-domain errors for infrastructure 5xx handling', async () => {
      const failingController = async () => {
        throw new Error('DynamoDB socket timeout');
      };
      const pipeline = composePipeline(services, failingController, [errorEnvelopeMiddleware()]);

      await assert.rejects(() => pipeline(makeEvent('GET', '/internal')), {
        name: 'Error',
        message: 'DynamoDB socket timeout',
      });
    });
  });

  describe('handleTtlRefreshStreamController edge cases', () => {
    it('should return an empty settlement report when stream batch contains no records', async () => {
      const report = await handleTtlRefreshStreamController(
        { correlationId: 'corr-empty', records: [] },
        services,
      );

      assert.deepEqual(report, { refreshed: 0, failed: [] });
    });
  });
});
