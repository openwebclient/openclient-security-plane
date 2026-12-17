import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import {
  BEX_CODES,
  createServices,
  mockSecurityPlaneConfig,
  startLocalWireServer,
  type LocalWireServerHandle,
} from '../dist/src/index.js';

interface WireEnvelope<T = Record<string, unknown>> {
  code?: number;
  type?: string;
  message?: string;
  data: T;
}

interface WireResponse<T = Record<string, unknown>> {
  status: number;
  headers: Headers;
  json: WireEnvelope<T>;
}

describe('Security Plane Wire-Protocol Integration (Dual-Mode Local / Live)', () => {
  let serverHandle: LocalWireServerHandle | null = null;
  let baseUrl = process.env.SECURITY_PLANE_LIVE_URL || '';

  before(async () => {
    if (!baseUrl) {
      const services = createServices(mockSecurityPlaneConfig());
      serverHandle = await startLocalWireServer(services, 0);
      baseUrl = serverHandle.baseUrl;
    }
  });

  after(async () => {
    if (serverHandle) await serverHandle.close();
  });

  async function requestJson<T = Record<string, unknown>>(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<WireResponse<T>> {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, headers: res.headers, json: (await res.json()) as WireEnvelope<T> };
  }

  it('runs end-to-end JWKS -> Device Auth -> Refresh Rotation -> Replay Block -> Concurrency Lease -> OAuth Vault over HTTP', async () => {
    const jwks = await requestJson<{ keys: Array<{ alg: string }> }>('GET', '/.well-known/jwks.json');
    assert.equal(jwks.status, 200);
    assert.equal(jwks.json.data.keys[0]?.alg, 'ES256');

    // 1. Device activation on TV-1
    const start1 = await requestJson<{ userCode: string; deviceCode: string }>('POST', '/v1/device-auth/start', {
      deviceId: 'tizen-tv-1',
      clientClass: 'smart-tv',
    });
    assert.equal(start1.status, 201);
    assert.equal(start1.headers.get('cache-control'), 'no-store');

    const approve1 = await requestJson('POST', '/v1/device-auth/approve', {
      userCode: start1.json.data.userCode,
      userId: 'user-wire-1',
      entitlements: { isPremium: true, maxConcurrentStreams: 1, maxMaturityRating: 'TV-MA', countryCode: 'US' },
    });
    assert.equal(approve1.status, 200);

    const token1 = await requestJson<{ accessToken: string; refreshToken: string; familyId: string }>(
      'POST',
      '/v1/device-auth/token',
      { deviceCode: start1.json.data.deviceCode },
    );
    assert.equal(token1.status, 200);
    const { accessToken, refreshToken, familyId } = token1.json.data;

    // 2. Rotate refresh token & verify replay attack kills family
    const rotated = await requestJson<{ generation: number }>('POST', '/v1/tokens/refresh', { familyId, refreshToken });
    assert.equal(rotated.status, 200);
    assert.equal(rotated.json.data.generation, 2);

    const replay = await requestJson<{ errorCode: string }>('POST', '/v1/tokens/refresh', { familyId, refreshToken });
    assert.equal(replay.status, 401);
    assert.equal(replay.json.data.errorCode, 'TOKEN_REUSE_REVOKED');

    // 3. Playback authorization + CloudFront cookies + second device BEX-STREAM-LIMIT-REACHED
    const auth1 = await requestJson<{ cloudfrontCookies: Record<string, string>; leaseId: string }>(
      'POST',
      '/v1/playback/authorize',
      { mediaId: 'show-1-ep-1', requiresPremium: true },
      { authorization: `Bearer ${accessToken}` },
    );
    assert.equal(auth1.status, 200);
    assert.ok(auth1.json.data.cloudfrontCookies['CloudFront-Signature']);

    const start2 = await requestJson<{ userCode: string; deviceCode: string }>('POST', '/v1/device-auth/start', {
      deviceId: 'webos-tv-2',
      clientClass: 'smart-tv',
    });
    await requestJson('POST', '/v1/device-auth/approve', {
      userCode: start2.json.data.userCode,
      userId: 'user-wire-1',
      entitlements: { isPremium: true, maxConcurrentStreams: 1, maxMaturityRating: 'TV-MA', countryCode: 'US' },
    });
    const token2 = await requestJson<{ accessToken: string }>('POST', '/v1/device-auth/token', {
      deviceCode: start2.json.data.deviceCode,
    });

    const blocked = await requestJson<{ errorCode: string }>(
      'POST',
      '/v1/playback/authorize',
      { mediaId: 'show-1-ep-1' },
      { authorization: `Bearer ${token2.json.data.accessToken}` },
    );
    assert.equal(blocked.status, 429);
    assert.equal(blocked.json.data.errorCode, BEX_CODES.STREAM_LIMIT_REACHED);

    // 4. Release TV-1 lease -> TV-2 succeeds
    const rel = await requestJson('DELETE', `/v1/playback/leases/${auth1.json.data.leaseId}?userId=user-wire-1`);
    assert.equal(rel.status, 200);

    const unblocked = await requestJson(
      'POST',
      '/v1/playback/authorize',
      { mediaId: 'show-1-ep-1' },
      { authorization: `Bearer ${token2.json.data.accessToken}` },
    );
    assert.equal(unblocked.status, 200);

    // 5. Partner OAuth vault encrypt + non-secret status
    const stored = await requestJson('PUT', '/v1/vault/tokens/trakt', {
      userId: 'user-wire-1',
      accessToken: 'secret-at',
      refreshToken: 'secret-rt',
      scope: 'scrobble',
      expiresAtEpochSec: Math.floor(Date.now() / 1000) + 3600,
    });
    assert.equal(stored.status, 201);

    const status = await requestJson<{ connected: boolean; accessToken?: string }>(
      'GET',
      '/v1/vault/tokens/trakt/status?userId=user-wire-1',
    );
    assert.equal(status.status, 200);
    assert.equal(status.json.data.connected, true);
    assert.equal(status.json.data.accessToken, undefined);
  });

  describe('wire server framing and error edge cases', () => {
    it('should return 400 Invalid Request when request body contains malformed JSON', async () => {
      const res = await fetch(`${baseUrl}/v1/device-auth/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{invalid-json',
      });
      const json = (await res.json()) as WireEnvelope;

      assert.equal(res.status, 400);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.equal(json.type, 'Invalid Request');
      assert.match(json.message ?? '', /Malformed JSON/i);
    });

    it('should reject oversized payloads exceeding 64KB cleanly without destabilizing the server', async () => {
      const oversizedPayload = JSON.stringify({ deviceId: 'x'.repeat(70 * 1024) });
      const res = await fetch(`${baseUrl}/v1/device-auth/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: oversizedPayload,
      });
      const json = (await res.json()) as WireEnvelope;

      assert.ok(res.status === 413 || res.status === 500, `Expected 413 or 500, received ${res.status}`);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.ok(json.type && json.type !== 'Success');

      // Server remains healthy for subsequent requests after rejecting the oversized payload
      const health = await requestJson<{ status: string }>('GET', '/healthz');
      assert.equal(health.status, 200);
      assert.equal(health.json.data.status, 'healthy');
    });

    it('should return 404 Not Found with cache-control: no-store for unknown HTTP routes', async () => {
      const res = await requestJson('GET', '/v1/does-not-exist');

      assert.equal(res.status, 404);
      if (!process.env.SECURITY_PLANE_LIVE_URL) {
        assert.equal(res.headers.get('cache-control'), 'no-store');
        assert.equal(res.json.type, 'Not Found');
      } else {
        // Live AWS API Gateway intentionally rejects unmatched routes at the edge without invoking privileged Lambdas
        assert.match(String(res.json.message || res.json.type || ''), /Not Found/i);
      }
    });

    it('should handle whitespace-only request bodies cleanly as empty payloads', async () => {
      const res = await fetch(`${baseUrl}/v1/device-auth/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '   \n\t  ',
      });
      const json = (await res.json()) as WireEnvelope;

      assert.equal(res.status, 400);
      assert.equal(json.type, 'Invalid Request');
      assert.match(json.message ?? '', /deviceId/);
    });
  });
});
