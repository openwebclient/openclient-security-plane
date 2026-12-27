import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createServices } from '#src/services/index';
import type { SecurityPlaneServices } from '#src/types/dependencies';
import type { HttpResponse } from '#src/types/event';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { getOAuthStatusController, storeOAuthTokenController } from '../oauthVaultController.ts';

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function readData(res: HttpResponse): Record<string, unknown> {
  assert.ok(isPlainRecord(res.body.data));
  return res.body.data;
}

describe('oauthVaultController', () => {
  let services: SecurityPlaneServices;
  let nowSec: number;

  beforeEach(() => {
    nowSec = 1_750_200_000;
    services = createServices(mockSecurityPlaneConfig(), { nowEpochSec: () => nowSec });
  });

  it('should reject invalid PUT payloads and default scope to presence:write', async () => {
    const badPut = await storeOAuthTokenController({
      method: 'PUT',
      path: '/v1/vault/tokens/discord',
      headers: {},
      query: {},
      pathParams: { provider: 'discord' },
      body: { userId: 'u-1', expiresAtEpochSec: 0 },
      correlationId: 'c1',
      dependencies: services,
    });
    assert.equal(badPut.statusCode, 400);

    const okPut = await storeOAuthTokenController({
      method: 'PUT',
      path: '/v1/vault/tokens/discord',
      headers: {},
      query: {},
      pathParams: { provider: 'discord' },
      body: { userId: 'u-scope', accessToken: 'at', refreshToken: 'rt', expiresAtEpochSec: nowSec + 3600 },
      correlationId: 'c2',
      dependencies: services,
    });
    assert.equal(okPut.statusCode, 201);
    assert.equal(readData(okPut)['scope'], 'presence:write');
  });

  it('should validate status query parameters and return non-secret connection status', async () => {
    const missingUser = await getOAuthStatusController({
      method: 'GET',
      path: '/v1/vault/tokens/discord/status',
      headers: {},
      query: {},
      pathParams: { provider: 'discord' },
      body: null,
      correlationId: 'c3',
      dependencies: services,
    });
    assert.equal(missingUser.statusCode, 400);

    const disconnected = await getOAuthStatusController({
      method: 'GET',
      path: '/v1/vault/tokens/unknown/status',
      headers: {},
      query: { userId: 'u-none' },
      pathParams: { provider: 'unknown' },
      body: null,
      correlationId: 'c4',
      dependencies: services,
    });
    assert.equal(disconnected.statusCode, 200);
    assert.deepEqual(disconnected.body.data, { connected: false, provider: 'unknown' });
  });
});
