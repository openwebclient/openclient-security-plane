import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { BEX_ERROR_CODES, BEX_ERROR_REGISTRY, isBexErrorCode } from '#contracts/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import {
  BEX_CODES,
  createServices,
  startLocalWireServer,
  type LocalWireServerHandle,
} from '#src/index';

interface WireEnvelope {
  code?: number;
  type?: string;
  message?: string;
  data: Record<string, unknown>;
}

interface WireResponse {
  status: number;
  headers: Headers;
  json: WireEnvelope;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function toWireEnvelope(raw: unknown): WireEnvelope {
  if (!isPlainRecord(raw)) {
    throw new TypeError('Expected JSON envelope object from wire server.');
  }

  const dataRaw = raw['data'];
  const data = isPlainRecord(dataRaw) ? dataRaw : {};

  return {
    ...(typeof raw['code'] === 'number' ? { code: raw['code'] } : {}),
    ...(typeof raw['type'] === 'string' ? { type: raw['type'] } : {}),
    ...(typeof raw['message'] === 'string' ? { message: raw['message'] } : {}),
    data,
  };
}

function readString(obj: Record<string, unknown>, key: string): string {
  const val = obj[key];
  assert.equal(typeof val, 'string', `Expected string "${key}" in response data.`);

  return String(val);
}

describe('Security Plane Wire-Protocol Integration (Dual-Mode Local / Live)', () => {
  let serverHandle: LocalWireServerHandle | null = null;
  let baseUrl = process.env['SECURITY_PLANE_LIVE_URL'] || '';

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

  async function requestJson(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<WireResponse> {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    return { status: res.status, headers: res.headers, json: toWireEnvelope(await res.json()) };
  }

  it('runs end-to-end JWKS -> Device Auth -> Refresh Rotation -> Replay Block -> Concurrency Lease -> OAuth Vault over HTTP', async () => {
    const jwks = await requestJson('GET', '/.well-known/jwks.json');
    assert.equal(jwks.status, 200);
    const keys = Array.isArray(jwks.json.data['keys']) ? jwks.json.data['keys'] : [];
    const firstKey = isPlainRecord(keys[0]) ? keys[0] : {};
    assert.equal(firstKey['alg'], 'ES256');

    const start1 = await requestJson('POST', '/v1/device-auth/start', {
      deviceId: 'tizen-tv-1',
      clientClass: 'smart-tv',
    });
    assert.equal(start1.status, 201);
    assert.equal(start1.headers.get('cache-control'), 'no-store');

    const approve1 = await requestJson('POST', '/v1/device-auth/approve', {
      userCode: readString(start1.json.data, 'userCode'),
      userId: 'user-wire-1',
      entitlements: { isPremium: true, maxConcurrentStreams: 1, maxMaturityRating: 'TV-MA', countryCode: 'US' },
    });
    assert.equal(approve1.status, 200);

    const token1 = await requestJson('POST', '/v1/device-auth/token', {
      deviceCode: readString(start1.json.data, 'deviceCode'),
    });
    assert.equal(token1.status, 200);
    const accessToken = readString(token1.json.data, 'accessToken');
    const refreshToken = readString(token1.json.data, 'refreshToken');
    const familyId = readString(token1.json.data, 'familyId');

    const rotated = await requestJson('POST', '/v1/tokens/refresh', { familyId, refreshToken });
    assert.equal(rotated.status, 200);
    assert.equal(rotated.json.data['generation'], 2);

    const replay = await requestJson('POST', '/v1/tokens/refresh', { familyId, refreshToken });
    assert.equal(replay.status, 401);
    assert.equal(replay.json.data['errorCode'], 'TOKEN_REUSE_REVOKED');

    const auth1 = await requestJson(
      'POST',
      '/v1/playback/authorize',
      { mediaId: 'show-1-ep-1', requiresPremium: true },
      { authorization: `Bearer ${accessToken}` },
    );
    assert.equal(auth1.status, 200);
    const cookies = isPlainRecord(auth1.json.data['cloudfrontCookies']) ? auth1.json.data['cloudfrontCookies'] : {};
    assert.ok(cookies['CloudFront-Signature']);

    const start2 = await requestJson('POST', '/v1/device-auth/start', {
      deviceId: 'webos-tv-2',
      clientClass: 'smart-tv',
    });
    await requestJson('POST', '/v1/device-auth/approve', {
      userCode: readString(start2.json.data, 'userCode'),
      userId: 'user-wire-1',
      entitlements: { isPremium: true, maxConcurrentStreams: 1, maxMaturityRating: 'TV-MA', countryCode: 'US' },
    });
    const token2 = await requestJson('POST', '/v1/device-auth/token', {
      deviceCode: readString(start2.json.data, 'deviceCode'),
    });
    const accessToken2 = readString(token2.json.data, 'accessToken');

    const blocked = await requestJson(
      'POST',
      '/v1/playback/authorize',
      { mediaId: 'show-1-ep-1' },
      { authorization: `Bearer ${accessToken2}` },
    );
    assert.equal(blocked.status, 429);
    assert.equal(blocked.json.data['errorCode'], BEX_CODES.STREAM_LIMIT_REACHED);

    const leaseId = readString(auth1.json.data, 'leaseId');
    const rel = await requestJson('DELETE', `/v1/playback/leases/${leaseId}?userId=user-wire-1`);
    assert.equal(rel.status, 200);

    const unblocked = await requestJson(
      'POST',
      '/v1/playback/authorize',
      { mediaId: 'show-1-ep-1' },
      { authorization: `Bearer ${accessToken2}` },
    );
    assert.equal(unblocked.status, 200);

    const stored = await requestJson('PUT', '/v1/vault/tokens/trakt', {
      userId: 'user-wire-1',
      accessToken: 'secret-at',
      refreshToken: 'secret-rt',
      scope: 'scrobble',
      expiresAtEpochSec: Math.floor(Date.now() / 1000) + 3600,
    });
    assert.equal(stored.status, 201);

    const status = await requestJson('GET', '/v1/vault/tokens/trakt/status?userId=user-wire-1');
    assert.equal(status.status, 200);
    assert.equal(status.json.data['connected'], true);
    assert.equal(status.json.data['accessToken'], undefined);
  });

  describe('wire server framing and error edge cases', () => {
    it('should return 400 Invalid Request when request body contains malformed JSON', async () => {
      const res = await fetch(`${baseUrl}/v1/device-auth/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{invalid-json',
      });
      const json = toWireEnvelope(await res.json());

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
      const json = toWireEnvelope(await res.json());

      assert.ok(res.status === 413 || res.status === 500, `Expected 413 or 500, received ${res.status}`);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.ok(json.type && json.type !== 'Success');

      const health = await requestJson('GET', '/healthz');
      assert.equal(health.status, 200);
      assert.equal(health.json.data['status'], 'healthy');
    });

    it('should return 404 Not Found with cache-control: no-store for unknown HTTP routes', async () => {
      const res = await requestJson('GET', '/v1/does-not-exist');

      assert.equal(res.status, 404);
      if (!process.env['SECURITY_PLANE_LIVE_URL']) {
        assert.equal(res.headers.get('cache-control'), 'no-store');
        assert.equal(res.json.type, 'Not Found');
      } else {
        assert.match(String(res.json.message || res.json.type || ''), /Not Found/i);
      }
    });

    it('should handle whitespace-only request bodies cleanly as empty payloads', async () => {
      const res = await fetch(`${baseUrl}/v1/device-auth/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '   \n\t  ',
      });
      const json = toWireEnvelope(await res.json());

      assert.equal(res.status, 400);
      assert.equal(json.type, 'Invalid Request');
      assert.match(json.message ?? '', /deviceId/);
    });

    it('supports feature-flags and remote-config CRUD, signed bundle evaluation, verification, and audit trail over HTTP', async () => {
      const flagRes = await requestJson('PUT', '/v1/config/flags/wire.hdr_playback', {
        valueType: 'boolean',
        defaultValue: false,
        enabled: true,
        channelDefaults: { canary: true },
        actor: 'wire-test',
      });
      assert.equal(flagRes.status, 200);
      assert.equal(flagRes.headers.get('cache-control'), 'no-store');

      const cfgRes = await requestJson('PUT', '/v1/config/remote/wire.player_limits', {
        namespace: 'player',
        releaseChannel: 'canary',
        payload: { maxBitrateKbps: 12000 },
        actor: 'wire-test',
      });
      assert.equal(cfgRes.status, 200);

      const evalRes = await requestJson('POST', '/v1/config/evaluate', {
        releaseChannel: 'canary',
        userId: 'user-wire-1',
      });
      assert.equal(evalRes.status, 200);

      const verifyRes = await requestJson('POST', '/v1/config/verify', evalRes.json.data);
      assert.equal(verifyRes.status, 200);
      assert.equal(verifyRes.json.data['valid'], true);

      const auditRes = await requestJson('GET', '/v1/config/audit/wire.hdr_playback');
      assert.equal(auditRes.status, 200);
      assert.ok(Array.isArray(auditRes.json.data['entries']) && auditRes.json.data['entries'].length >= 1);
    });

    it('supports multi-profile CRUD, salted PIN verification, maturity-rating enforcement, and cross-device preference sync over HTTP', async () => {
      const createRes = await requestJson('POST', '/v1/profiles', {
        accountId: 'acct-wire-1',
        displayName: 'Kids Viewer',
        avatarId: 'avatar-owl',
        locale: 'en-US',
        maturityRating: 'PG',
        isKids: true,
        pin: '2468',
      });
      assert.equal(createRes.status, 201);
      const profileId = String(createRes.json.data['profileId']);
      assert.equal(createRes.json.data['hasPin'], true);
      assert.equal(createRes.json.data['pinHash'], undefined);

      const verifyRes = await requestJson('POST', `/v1/profiles/acct-wire-1/${profileId}/pin/verify`, { pin: '2468' });
      assert.equal(verifyRes.status, 200);
      assert.equal(verifyRes.json.data['verified'], true);

      const blockedRatingRes = await requestJson('POST', `/v1/profiles/acct-wire-1/${profileId}/ratings/check`, {
        contentRating: 'TV-MA',
        pin: '2468',
      });
      assert.equal(blockedRatingRes.status, 403);

      const syncRes = await requestJson('PUT', `/v1/profiles/acct-wire-1/${profileId}/preferences`, {
        captionsEnabled: true,
        captionLanguage: 'es-ES',
        playbackQuality: '1080p',
        expectedRevision: 0,
      });
      assert.equal(syncRes.status, 200);
      assert.equal(syncRes.json.data['revision'], 1);

      const delRes = await requestJson('DELETE', `/v1/profiles/acct-wire-1/${profileId}`);
      assert.equal(delRes.status, 200);
    });

    it('supports hardened device activation with signed QR verify, fingerprint binding, revocation, and audit trail over HTTP', async () => {
      const startRes = await requestJson('POST', '/v1/device-auth/hardened/start', {
        deviceId: 'tv-wire-hard-1',
        clientClass: 'smart-tv',
        deviceFingerprint: { model: 'Bravia-XR', os: 'GoogleTV' },
        clientIp: '198.51.100.55',
      });
      assert.equal(startRes.status, 201);
      const challengeId = String(startRes.json.data['challengeId']);
      const qrToken = startRes.json.data['qrToken'];
      assert.ok(challengeId);
      assert.ok(qrToken);

      const verifyRes = await requestJson('POST', '/v1/device-auth/qr/verify', {
        qrToken,
        deviceFingerprint: { os: 'googletv', model: 'bravia-xr' },
        clientIp: '198.51.100.55',
      });
      assert.equal(verifyRes.status, 200);
      assert.equal(verifyRes.json.data['valid'], true);

      const replayRes = await requestJson('POST', '/v1/device-auth/qr/verify', {
        qrToken,
        deviceFingerprint: { os: 'googletv', model: 'bravia-xr' },
        clientIp: '198.51.100.55',
      });
      assert.equal(replayRes.status, 409);

      const revokeRes = await requestJson('POST', '/v1/device-auth/revoke', {
        challengeId,
        reason: 'WIRE_TEST_REVOKE',
      });
      assert.equal(revokeRes.status, 200);
      assert.equal(revokeRes.json.data['status'], 'REVOKED');

      const auditRes = await requestJson('GET', `/v1/device-auth/audit/${challengeId}`);
      assert.equal(auditRes.status, 200);
      assert.ok(Array.isArray(auditRes.json.data['entries']) && auditRes.json.data['entries'].length >= 4);
    });

    it('emits every canonical BEX_ERROR_CODES restriction with matching HTTP status over HTTP wire', async () => {
      const start = await requestJson('POST', '/v1/device-auth/start', {
        deviceId: 'tv-bex-span-1',
        clientClass: 'smart-tv',
      });
      assert.equal(start.status, 201);
      const userCode = String(start.json.data['userCode']);
      const deviceCode = String(start.json.data['deviceCode']);

      const approve = await requestJson('POST', '/v1/device-auth/approve', {
        userCode,
        userId: 'usr-bex-span',
        entitlements: {
          isPremium: false,
          maxMaturityRating: 'PG',
          countryCode: 'US',
          maxConcurrentStreams: 1,
        },
      });
      assert.equal(approve.status, 200);

      const tokenRes = await requestJson('POST', '/v1/device-auth/token', { deviceCode });
      assert.equal(tokenRes.status, 200);
      const accessToken = String(tokenRes.json.data['accessToken']);

      const cases = [
        {
          expectedCode: BEX_ERROR_CODES.PREMIUM_REQUIRED,
          payload: { mediaId: 'mov-prem', requiresPremium: true },
        },
        {
          expectedCode: BEX_ERROR_CODES.MATURED_CONTENT,
          payload: { mediaId: 'mov-ma', maturityRating: 'TV-MA' },
        },
        {
          expectedCode: BEX_ERROR_CODES.GEO_LOCATION,
          payload: { mediaId: 'mov-geo', allowedCountries: ['JP'] },
        },
        {
          expectedCode: BEX_ERROR_CODES.DEVICE_NOT_ENTITLED,
          payload: { mediaId: 'mov-dev', deviceClass: 'web', allowedDeviceClasses: ['tv'] },
        },
      ] as const;

      for (const testCase of cases) {
        const res = await requestJson('POST', '/v1/playback/authorize', testCase.payload, {
          authorization: `Bearer ${accessToken}`,
        });
        const errorCode = res.json.data['errorCode'];
        assert.ok(isBexErrorCode(errorCode));
        assert.equal(errorCode, testCase.expectedCode);
        assert.equal(res.status, BEX_ERROR_REGISTRY[testCase.expectedCode].httpStatus);
      }

      const firstLease = await requestJson(
        'POST',
        '/v1/playback/authorize',
        { mediaId: 'mov-ok' },
        { authorization: `Bearer ${accessToken}` },
      );
      assert.equal(firstLease.status, 200);

      const tv2Start = await requestJson('POST', '/v1/device-auth/start', {
        deviceId: 'tv-bex-span-2',
        clientClass: 'smart-tv',
      });
      await requestJson('POST', '/v1/device-auth/approve', {
        userCode: String(tv2Start.json.data['userCode']),
        userId: 'usr-bex-span',
        entitlements: { isPremium: false, maxMaturityRating: 'PG', countryCode: 'US', maxConcurrentStreams: 1 },
      });
      const tv2Token = await requestJson('POST', '/v1/device-auth/token', {
        deviceCode: String(tv2Start.json.data['deviceCode']),
      });
      const limitRes = await requestJson(
        'POST',
        '/v1/playback/authorize',
        { mediaId: 'mov-ok' },
        { authorization: `Bearer ${String(tv2Token.json.data['accessToken'])}` },
      );
      assert.equal(limitRes.json.data['errorCode'], BEX_ERROR_CODES.STREAM_LIMIT_REACHED);
      assert.equal(limitRes.status, BEX_ERROR_REGISTRY[BEX_ERROR_CODES.STREAM_LIMIT_REACHED].httpStatus);
    });
  });
});
