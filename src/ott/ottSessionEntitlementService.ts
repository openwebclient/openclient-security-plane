import { BEX_CODES } from '#src/constants/security';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { generateOpaqueToken, signJwt, verifyJwt } from '#src/crypto/tokenUtils';
import { BusinessRestrictionError, SecurityDomainError } from '#src/errors/index';
import { assertPlaybackPolicy } from '#src/services/serviceHelpers';
import type { DynamoDocumentStore, DynamoRecord } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { UserEntitlements } from '#src/types/domain';
import type { OttCatalogItem } from './ottCatalogFixtures.ts';

/** Input contract for acquiring an OTT concurrent-stream lease and signed playback token. */
export interface OttPlaybackStartInput {
  readonly accountId: string;
  readonly profileId: string;
  readonly deviceId: string;
  readonly deviceClass: string;
  readonly entitlements: UserEntitlements;
  readonly item: OttCatalogItem;
}

/** Deterministic schema-versioned playback session grant returned by `OttSessionEntitlementService`. */
export interface OttPlaybackSessionGrant {
  readonly schemaVersion: '1.0.0';
  readonly leaseId: string;
  readonly itemId: string;
  readonly playbackToken: string;
  readonly expiresAtEpochSec: number;
  readonly activeStreams: number;
  readonly maxConcurrentStreams: number;
}

/** Result returned when extending an active OTT playback session heartbeat. */
export interface OttHeartbeatResult {
  readonly schemaVersion: '1.0.0';
  readonly ok: true;
  readonly itemId: string;
  readonly leaseId: string | null;
  readonly expiresAtEpochSec: number | null;
  readonly activeStreams: number;
}

/** Result returned when releasing an active OTT playback session. */
export interface OttReleaseSessionResult {
  readonly released: true;
  readonly itemId: string;
  readonly activeStreams: number;
}

/** Verified short-TTL playback JWT claims after KMS signature and optional lease verification. */
export interface VerifiedOttPlaybackToken {
  readonly accountId: string;
  readonly profileId: string;
  readonly deviceId: string;
  readonly deviceClass: string;
  readonly itemId: string;
  readonly leaseId: string;
  readonly kid: string;
  readonly expiresAtEpochSec: number;
}

/** Deterministic offline download entitlement grant signed by KMS. */
export interface OttOfflineEntitlementGrant {
  readonly schemaVersion: '1.0.0';
  readonly itemId: string;
  readonly licenseToken: string;
  readonly streamUrl: string;
  readonly expiresInSec: number;
  readonly expiresAtEpochSec: number;
}

interface StoredOttLease extends DynamoRecord {
  leaseId: string;
  accountId: string;
  profileId: string;
  deviceId: string;
  deviceClass: string;
  itemId: string;
}

const OFFLINE_ENTITLEMENT_TTL_SEC = 172_800;

function parseOttLease(record: DynamoRecord | null): StoredOttLease | null {
  if (!record) return null;
  const { pk, sk, leaseId, accountId, profileId, deviceId, deviceClass, itemId } = record;
  if (
    typeof pk !== 'string' || typeof sk !== 'string' || typeof leaseId !== 'string' ||
    typeof accountId !== 'string' || typeof deviceId !== 'string' || typeof itemId !== 'string'
  ) {
    return null;
  }

  return {
    ...record,
    pk,
    sk,
    leaseId,
    accountId,
    profileId: typeof profileId === 'string' ? profileId : 'prof-main',
    deviceId,
    deviceClass: typeof deviceClass === 'string' ? deviceClass : 'web',
    itemId,
  };
}

function toPolicyInput(input: OttPlaybackStartInput, accessToken: string) {
  return {
    accessToken,
    mediaId: input.item.id,
    deviceClass: input.deviceClass,
    ...(input.item.requiresPremium !== undefined ? { requiresPremium: input.item.requiresPremium } : {}),
    ...(input.item.maturityRating !== undefined ? { maturityRating: input.item.maturityRating } : {}),
    ...(input.item.allowedCountries !== undefined ? { allowedCountries: input.item.allowedCountries } : {}),
    ...(input.item.allowedDeviceClasses !== undefined ? { allowedDeviceClasses: input.item.allowedDeviceClasses } : {}),
  };
}

/**
 * Enforces OTT entitlement policy (`BEX-*`), DynamoDB TTL concurrent-stream leases inside
 * `OTT_USER#<accountId>`, and KMS-signed playback/offline tokens with rotation support.
 */
export class OttSessionEntitlementService {
  private readonly config: SecurityPlaneConfig;
  private readonly store: DynamoDocumentStore;
  private readonly cryptoProvider: KmsCryptoProvider;
  private readonly nowEpochSec: () => number;

  constructor(
    config: SecurityPlaneConfig,
    store: DynamoDocumentStore,
    cryptoProvider: KmsCryptoProvider,
    nowEpochSec: () => number = () => Math.floor(Date.now() / 1000),
  ) {
    this.config = config;
    this.store = store;
    this.cryptoProvider = cryptoProvider;
    this.nowEpochSec = nowEpochSec;
  }

  async startPlaybackSession(input: OttPlaybackStartInput): Promise<OttPlaybackSessionGrant> {
    assertPlaybackPolicy(toPolicyInput(input, 'ott-session'), input.entitlements, () => {});

    const pk = `OTT_USER#${input.accountId}`;
    const leases = (await this.store.queryByPk(pk, 'STREAM_LEASE#'))
      .map(parseOttLease)
      .filter((entry): entry is StoredOttLease => entry !== null);
    const sameDeviceLease = leases.find((lease) => lease.deviceId === input.deviceId);

    if (!sameDeviceLease && leases.length >= input.entitlements.maxConcurrentStreams) {
      throw new BusinessRestrictionError(
        BEX_CODES.STREAM_LIMIT_REACHED,
        `Concurrent stream limit (${input.entitlements.maxConcurrentStreams}) reached.`,
        429,
      );
    }

    const now = this.nowEpochSec();
    const leaseId = sameDeviceLease?.leaseId ?? generateOpaqueToken(16);
    const leaseExpires = now + this.config.leaseTtlSec;
    const tokenExpires = now + this.config.playbackTokenTtlSec;

    await this.store.putItem({
      pk,
      sk: `STREAM_LEASE#${leaseId}`,
      ttl: leaseExpires,
      leaseId,
      accountId: input.accountId,
      profileId: input.profileId,
      deviceId: input.deviceId,
      deviceClass: input.deviceClass,
      itemId: input.item.id,
      lastHeartbeatEpochSec: now,
    });

    const playbackToken = await signJwt(
      {
        iss: this.config.issuer,
        aud: 'openclient-playback-edge',
        sub: input.accountId,
        profileId: input.profileId,
        deviceId: input.deviceId,
        deviceClass: input.deviceClass,
        itemId: input.item.id,
        leaseId,
        iat: now,
        exp: tokenExpires,
      },
      this.cryptoProvider,
    );

    return {
      schemaVersion: '1.0.0',
      leaseId,
      itemId: input.item.id,
      playbackToken,
      expiresAtEpochSec: tokenExpires,
      activeStreams: sameDeviceLease ? leases.length : leases.length + 1,
      maxConcurrentStreams: input.entitlements.maxConcurrentStreams,
    };
  }

  async heartbeatSession(
    accountId: string,
    itemId: string,
    deviceId: string,
    leaseId?: string,
  ): Promise<OttHeartbeatResult> {
    const pk = `OTT_USER#${accountId}`;
    const now = this.nowEpochSec();
    const leases = (await this.store.queryByPk(pk, 'STREAM_LEASE#'))
      .map(parseOttLease)
      .filter((entry): entry is StoredOttLease => entry !== null);

    let target: StoredOttLease | undefined;
    if (leaseId) {
      target = leases.find((lease) => lease.leaseId === leaseId);
      if (!target) {
        throw new SecurityDomainError('Not Found', 'LEASE_NOT_FOUND', 'Playback lease not found or expired.', 404);
      }
    } else {
      target = leases.find((lease) => lease.deviceId === deviceId && lease.itemId === itemId) ??
        leases.find((lease) => lease.deviceId === deviceId);
    }

    if (!target) {
      return { schemaVersion: '1.0.0', ok: true, itemId, leaseId: null, expiresAtEpochSec: null, activeStreams: leases.length };
    }

    const expiresAtEpochSec = now + this.config.leaseTtlSec;
    await this.store.putItem({ ...target, ttl: expiresAtEpochSec, lastHeartbeatEpochSec: now });

    return {
      schemaVersion: '1.0.0',
      ok: true,
      itemId,
      leaseId: target.leaseId,
      expiresAtEpochSec,
      activeStreams: leases.length,
    };
  }

  async releaseSession(
    accountId: string,
    itemId: string,
    deviceId: string,
    leaseId?: string,
  ): Promise<OttReleaseSessionResult> {
    const pk = `OTT_USER#${accountId}`;
    if (leaseId) {
      await this.store.deleteItem(pk, `STREAM_LEASE#${leaseId}`);
    } else {
      const leases = (await this.store.queryByPk(pk, 'STREAM_LEASE#'))
        .map(parseOttLease)
        .filter((entry): entry is StoredOttLease => entry !== null);
      for (const lease of leases) {
        if (lease.itemId === itemId && lease.deviceId === deviceId) {
          await this.store.deleteItem(pk, lease.sk);
        }
      }
    }

    const remaining = await this.store.queryByPk(pk, 'STREAM_LEASE#');

    return { released: true, itemId, activeStreams: remaining.length };
  }

  async verifyPlaybackToken(
    token: string,
    options: { checkActiveLease?: boolean } = {},
  ): Promise<VerifiedOttPlaybackToken | null> {
    const verified = await verifyJwt(token, this.cryptoProvider, this.nowEpochSec());
    if (!verified || verified.claims['iss'] !== this.config.issuer || verified.claims['aud'] !== 'openclient-playback-edge') {
      return null;
    }

    const { sub, profileId, deviceId, deviceClass, itemId, leaseId, exp } = verified.claims;
    if (typeof sub !== 'string' || typeof itemId !== 'string' || typeof leaseId !== 'string') {
      return null;
    }

    if (options.checkActiveLease) {
      const active = parseOttLease(await this.store.getItem(`OTT_USER#${sub}`, `STREAM_LEASE#${leaseId}`, true));
      if (!active) return null;
    }

    return {
      accountId: sub,
      profileId: typeof profileId === 'string' ? profileId : 'prof-main',
      deviceId: typeof deviceId === 'string' ? deviceId : 'dev-default',
      deviceClass: typeof deviceClass === 'string' ? deviceClass : 'web',
      itemId,
      leaseId,
      kid: verified.header.kid,
      expiresAtEpochSec: typeof exp === 'number' ? exp : 0,
    };
  }

  async issueOfflineEntitlement(input: OttPlaybackStartInput): Promise<OttOfflineEntitlementGrant> {
    assertPlaybackPolicy(toPolicyInput(input, 'ott-offline'), input.entitlements, () => {});

    const now = this.nowEpochSec();
    const expiresAtEpochSec = now + OFFLINE_ENTITLEMENT_TTL_SEC;
    const licenseToken = await signJwt(
      {
        iss: this.config.issuer,
        aud: 'openclient-offline-entitlement',
        sub: input.accountId,
        profileId: input.profileId,
        deviceId: input.deviceId,
        deviceClass: input.deviceClass,
        itemId: input.item.id,
        iat: now,
        exp: expiresAtEpochSec,
      },
      this.cryptoProvider,
    );

    return {
      schemaVersion: '1.0.0',
      itemId: input.item.id,
      licenseToken,
      streamUrl: input.item.streamUrl,
      expiresInSec: OFFLINE_ENTITLEMENT_TTL_SEC,
      expiresAtEpochSec,
    };
  }
}
