import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BEX_CODES } from '#src/constants/security';
import { createLocalKmsCryptoProvider } from '#src/crypto/kmsSigner';
import { BusinessRestrictionError, SecurityDomainError } from '#src/errors/index';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import { mockSecurityPlaneConfig, mockUserEntitlements } from '#src/__fixtures__/index';
import type { OttCatalogItem } from '../ottCatalogFixtures.ts';
import { OttSessionEntitlementService } from '../ottSessionEntitlementService.ts';

function sampleItem(overrides: Partial<OttCatalogItem> = {}): OttCatalogItem {
  return {
    id: 'ott-test-01',
    title: 'Test Title',
    type: 'movie',
    description: 'Test',
    genres: ['sci-fi'],
    streamUrl: 'https://cdn.example.com/master.m3u8',
    format: 'hls',
    audioTracks: ['en-US'],
    subtitleTracks: ['off'],
    skipSegments: [],
    ...overrides,
  };
}

describe('OttSessionEntitlementService', () => {
  it('enforces BEX-* tier, maturity, geo, and device-class entitlement gates', async () => {
    const now = 1_700_000_000;
    const config = mockSecurityPlaneConfig();
    const store = createInMemoryDynamoStore(() => now);
    const crypto = createLocalKmsCryptoProvider(config.signingKeyId, config.vaultKeyId);
    const sut = new OttSessionEntitlementService(config, store, crypto, () => now);

    const freeUsWeb = mockUserEntitlements({ isPremium: false, maxMaturityRating: 'PG', countryCode: 'CA' });

    await assert.rejects(
      () => sut.startPlaybackSession({
        accountId: 'acct-1',
        profileId: 'prof-main',
        deviceId: 'dev-1',
        deviceClass: 'web',
        entitlements: freeUsWeb,
        item: sampleItem({ requiresPremium: true }),
      }),
      (err) => err instanceof BusinessRestrictionError && err.errorCode === BEX_CODES.PREMIUM_REQUIRED && err.statusCode === 403,
    );

    await assert.rejects(
      () => sut.startPlaybackSession({
        accountId: 'acct-1',
        profileId: 'prof-main',
        deviceId: 'dev-1',
        deviceClass: 'web',
        entitlements: freeUsWeb,
        item: sampleItem({ maturityRating: 'TV-MA' }),
      }),
      (err) => err instanceof BusinessRestrictionError && err.errorCode === BEX_CODES.MATURED_CONTENT && err.statusCode === 403,
    );

    await assert.rejects(
      () => sut.startPlaybackSession({
        accountId: 'acct-1',
        profileId: 'prof-main',
        deviceId: 'dev-1',
        deviceClass: 'web',
        entitlements: freeUsWeb,
        item: sampleItem({ allowedCountries: ['US', 'GB'] }),
      }),
      (err) => err instanceof BusinessRestrictionError && err.errorCode === BEX_CODES.GEO_LOCATION && err.statusCode === 403,
    );

    await assert.rejects(
      () => sut.startPlaybackSession({
        accountId: 'acct-1',
        profileId: 'prof-main',
        deviceId: 'dev-1',
        deviceClass: 'mobile',
        entitlements: mockUserEntitlements(),
        item: sampleItem({ allowedDeviceClasses: ['tv', 'web'] }),
      }),
      (err) => err instanceof BusinessRestrictionError && err.errorCode === BEX_CODES.DEVICE_NOT_ENTITLED && err.statusCode === 403,
    );
  });

  it('enforces concurrent-stream cap, idempotent same-device re-acquisition, heartbeat TTL, and release', async () => {
    let now = 1_700_000_000;
    const config = mockSecurityPlaneConfig({ leaseTtlSec: 60, playbackTokenTtlSec: 120 });
    const store = createInMemoryDynamoStore(() => now);
    const crypto = createLocalKmsCryptoProvider(config.signingKeyId, config.vaultKeyId);
    const sut = new OttSessionEntitlementService(config, store, crypto, () => now);
    const entitlements = mockUserEntitlements({ maxConcurrentStreams: 2 });
    const item = sampleItem();

    const g1 = await sut.startPlaybackSession({
      accountId: 'acct-cap',
      profileId: 'prof-main',
      deviceId: 'dev-1',
      deviceClass: 'tv',
      entitlements,
      item,
    });
    assert.equal(g1.schemaVersion, '1.0.0');
    assert.equal(g1.activeStreams, 1);

    const g1Same = await sut.startPlaybackSession({
      accountId: 'acct-cap',
      profileId: 'prof-main',
      deviceId: 'dev-1',
      deviceClass: 'tv',
      entitlements,
      item,
    });
    assert.equal(g1Same.leaseId, g1.leaseId);
    assert.equal(g1Same.activeStreams, 1);

    const g2 = await sut.startPlaybackSession({
      accountId: 'acct-cap',
      profileId: 'prof-main',
      deviceId: 'dev-2',
      deviceClass: 'web',
      entitlements,
      item,
    });
    assert.equal(g2.activeStreams, 2);

    await assert.rejects(
      () => sut.startPlaybackSession({
        accountId: 'acct-cap',
        profileId: 'prof-main',
        deviceId: 'dev-3',
        deviceClass: 'mobile',
        entitlements,
        item,
      }),
      (err) => err instanceof BusinessRestrictionError && err.errorCode === BEX_CODES.STREAM_LIMIT_REACHED && err.statusCode === 429,
    );

    now += 30;
    const hb = await sut.heartbeatSession('acct-cap', item.id, 'dev-1', g1.leaseId);
    assert.equal(hb.leaseId, g1.leaseId);
    assert.equal(hb.expiresAtEpochSec, now + 60);

    await assert.rejects(
      () => sut.heartbeatSession('acct-cap', item.id, 'dev-1', 'nonexistent-lease'),
      (err) => err instanceof SecurityDomainError && err.errorCode === 'LEASE_NOT_FOUND' && err.statusCode === 404,
    );

    const rel = await sut.releaseSession('acct-cap', item.id, 'dev-2', g2.leaseId);
    assert.equal(rel.released, true);
    assert.equal(rel.activeStreams, 1);

    assert.equal(await sut.verifyPlaybackToken(g2.playbackToken, { checkActiveLease: true }), null);

    const g3 = await sut.startPlaybackSession({
      accountId: 'acct-cap',
      profileId: 'prof-main',
      deviceId: 'dev-3',
      deviceClass: 'mobile',
      entitlements,
      item,
    });
    assert.equal(g3.activeStreams, 2);
  });

  it('verifies short-TTL KMS-signed playback tokens across KMS key rotation and signs offline entitlements', async () => {
    let now = 1_700_000_000;
    const config = mockSecurityPlaneConfig({ playbackTokenTtlSec: 180 });
    const store = createInMemoryDynamoStore(() => now);
    const oldKms = createLocalKmsCryptoProvider('alias/jwt-v1', config.vaultKeyId);
    const sutOld = new OttSessionEntitlementService(config, store, oldKms, () => now);

    const grant = await sutOld.startPlaybackSession({
      accountId: 'acct-rot',
      profileId: 'prof-main',
      deviceId: 'dev-1',
      deviceClass: 'web',
      entitlements: mockUserEntitlements(),
      item: sampleItem(),
    });

    const newKms = createLocalKmsCryptoProvider('alias/jwt-v2', config.vaultKeyId, { retiringProviders: [oldKms] });
    const sutNew = new OttSessionEntitlementService(config, store, newKms, () => now);

    const verified = await sutNew.verifyPlaybackToken(grant.playbackToken, { checkActiveLease: true });
    assert.equal(verified?.kid, 'alias/jwt-v1');
    assert.equal(verified?.leaseId, grant.leaseId);

    const offline = await sutNew.issueOfflineEntitlement({
      accountId: 'acct-rot',
      profileId: 'prof-main',
      deviceId: 'dev-1',
      deviceClass: 'mobile',
      entitlements: mockUserEntitlements(),
      item: sampleItem({ requiresPremium: true }),
    });
    assert.equal(offline.schemaVersion, '1.0.0');
    assert.equal(offline.licenseToken.split('.').length, 3);

    now += 200;
    assert.equal(await sutNew.verifyPlaybackToken(grant.playbackToken), null);
  });
});
