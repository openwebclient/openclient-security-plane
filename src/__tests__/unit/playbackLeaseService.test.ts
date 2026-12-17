import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  BEX_CODES,
  SecurityDomainError,
  createServices,
  mockSecurityPlaneConfig,
  mockUserEntitlements,
  verifyJwt,
  type PlaybackLeaseService,
  type SecurityPlaneServices,
  type UserEntitlements,
} from '../../../dist/src/index.js';

describe('PlaybackLeaseService (Entitlements, Concurrency Leases & Edge Signing)', () => {
  let sut: PlaybackLeaseService;
  let services: SecurityPlaneServices;
  let nowSec: number;

  async function mintAccessToken(
    deviceId: string,
    userId: string,
    entitlementOverrides: Partial<UserEntitlements> = {},
  ): Promise<string> {
    const start = await services.deviceAuthService.startDeviceAuthorization(deviceId, 'smart-tv', 'c1');
    await services.deviceAuthService.approveDeviceAuthorization(
      start.userCode,
      userId,
      mockUserEntitlements(entitlementOverrides),
      true,
      'c2',
    );
    const pair = await services.deviceAuthService.exchangeDeviceCode(start.deviceCode, 'c3');
    return pair.accessToken;
  }

  beforeEach(() => {
    nowSec = 1_750_100_000;
    services = createServices(mockSecurityPlaneConfig(), { nowEpochSec: () => nowSec });
    sut = services.playbackLeaseService;
  });

  it('authorizes playback, mints KMS-signed playback/DRM tokens and CloudFront cookies, and enforces stream limits', async () => {
    const tokenTv1 = await mintAccessToken('tv-1', 'user-1', { maxConcurrentStreams: 1 });
    const tokenTv2 = await mintAccessToken('tv-2', 'user-1', { maxConcurrentStreams: 1 });

    const grant = await sut.authorizePlayback({ accessToken: tokenTv1, mediaId: 'ep-101', requiresPremium: true }, 'c-play-1');
    assert.equal(grant.activeLeaseCount, 1);
    assert.ok(grant.cloudfrontCookies['CloudFront-Policy']);
    assert.ok(grant.cloudfrontCookies['CloudFront-Signature']);
    assert.equal(grant.cloudfrontCookies['CloudFront-Key-Pair-Id'], 'K2TESTKEYPAIR');

    const verifiedPlayback = await verifyJwt(grant.playbackToken, services.crypto, nowSec);
    assert.equal(verifiedPlayback?.claims.mediaId, 'ep-101');
    assert.equal(verifiedPlayback?.claims.leaseId, grant.leaseId);

    // Same device re-entry reuses existing lease slot
    const regrant = await sut.authorizePlayback({ accessToken: tokenTv1, mediaId: 'ep-102' }, 'c-play-1b');
    assert.equal(regrant.leaseId, grant.leaseId);
    assert.equal(regrant.activeLeaseCount, 1);

    // Second concurrent device hits authoritative BEX-STREAM-LIMIT-REACHED
    await assert.rejects(
      () => sut.authorizePlayback({ accessToken: tokenTv2, mediaId: 'ep-101' }, 'c-play-2'),
      (err: unknown) =>
        err instanceof SecurityDomainError &&
        err.statusCode === 429 &&
        err.errorCode === BEX_CODES.STREAM_LIMIT_REACHED,
    );

    // Heartbeat extends TTL; release unblocks second device
    const hb = await sut.heartbeatLease('user-1', grant.leaseId);
    assert.equal(hb.leaseId, grant.leaseId);

    await sut.releaseLease('user-1', grant.leaseId);
    const grant2 = await sut.authorizePlayback({ accessToken: tokenTv2, mediaId: 'ep-101' }, 'c-play-3');
    assert.equal(grant2.activeLeaseCount, 1);
  });

  it('enforces BEX-PREMIUM-REQUIRED, BEX-MATURED-CONTENT, and BEX-GEO-LOCATION gates', async () => {
    const freeKidToken = await mintAccessToken('tv-kid', 'user-kid', {
      isPremium: false,
      maxMaturityRating: 'PG',
      countryCode: 'CA',
    });

    await assert.rejects(
      () => sut.authorizePlayback({ accessToken: freeKidToken, mediaId: 'm1', requiresPremium: true }, 'c1'),
      (err: unknown) =>
        err instanceof SecurityDomainError &&
        err.statusCode === 403 &&
        err.errorCode === BEX_CODES.PREMIUM_REQUIRED,
    );

    await assert.rejects(
      () => sut.authorizePlayback({ accessToken: freeKidToken, mediaId: 'm2', maturityRating: 'TV-MA' }, 'c2'),
      (err: unknown) =>
        err instanceof SecurityDomainError &&
        err.statusCode === 403 &&
        err.errorCode === BEX_CODES.MATURED_CONTENT,
    );

    await assert.rejects(
      () => sut.authorizePlayback({ accessToken: freeKidToken, mediaId: 'm3', allowedCountries: ['US', 'GB'] }, 'c3'),
      (err: unknown) =>
        err instanceof SecurityDomainError &&
        err.statusCode === 403 &&
        err.errorCode === BEX_CODES.GEO_LOCATION,
    );
  });
});
