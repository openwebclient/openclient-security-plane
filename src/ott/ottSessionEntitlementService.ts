import { HTTP_STATUS } from '#src/constants/httpStatus';
import { BEX_CODES } from '#src/constants/security';
import { MS_PER_SECOND } from '#src/constants/time';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { generateOpaqueToken, signJwt } from '#src/crypto/tokenUtils';
import { BusinessRestrictionError, SecurityDomainError } from '#src/errors/index';
import { assertPlaybackPolicy } from '#src/services/serviceHelpers';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import {
  mintOfflineEntitlementGrant,
  parseOttLease,
  toOttPolicyInput,
  verifyOttPlaybackJwt,
  type OttHeartbeatResult,
  type OttOfflineEntitlementGrant,
  type OttPlaybackSessionGrant,
  type OttPlaybackStartInput,
  type OttReleaseSessionResult,
  type StoredOttLease,
  type VerifiedOttPlaybackToken,
} from './ottSessionTypes.ts';

export type {
  OttHeartbeatResult,
  OttOfflineEntitlementGrant,
  OttPlaybackSessionGrant,
  OttPlaybackStartInput,
  OttReleaseSessionResult,
  VerifiedOttPlaybackToken,
};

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
    nowEpochSec: () => number = () => Math.floor(Date.now() / MS_PER_SECOND),
  ) {
    this.config = config;
    this.store = store;
    this.cryptoProvider = cryptoProvider;
    this.nowEpochSec = nowEpochSec;
  }

  async startPlaybackSession(input: OttPlaybackStartInput): Promise<OttPlaybackSessionGrant> {
    assertPlaybackPolicy(toOttPolicyInput(input, 'ott-session'), input.entitlements, () => {});

    const pk = `OTT_USER#${input.accountId}`;
    const leases = (await this.store.queryByPk(pk, 'STREAM_LEASE#'))
      .map(parseOttLease)
      .filter((entry): entry is StoredOttLease => entry !== null);
    const sameDeviceLease = leases.find((lease) => lease.deviceId === input.deviceId);

    if (!sameDeviceLease && leases.length >= input.entitlements.maxConcurrentStreams) {
      throw new BusinessRestrictionError(
        BEX_CODES.STREAM_LIMIT_REACHED,
        `Concurrent stream limit (${input.entitlements.maxConcurrentStreams}) reached.`,
      );
    }

    const now = this.nowEpochSec();
    const leaseId = sameDeviceLease?.leaseId ?? generateOpaqueToken(16);
    const tokenExpires = now + this.config.playbackTokenTtlSec;

    await this.store.putItem({
      pk,
      sk: `STREAM_LEASE#${leaseId}`,
      ttl: now + this.config.leaseTtlSec,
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

  async heartbeatSession(accountId: string, itemId: string, deviceId: string, leaseId?: string): Promise<OttHeartbeatResult> {
    const pk = `OTT_USER#${accountId}`;
    const now = this.nowEpochSec();
    const leases = (await this.store.queryByPk(pk, 'STREAM_LEASE#'))
      .map(parseOttLease)
      .filter((entry): entry is StoredOttLease => entry !== null);

    const target = leaseId
      ? leases.find((lease) => lease.leaseId === leaseId)
      : leases.find((lease) => lease.deviceId === deviceId && lease.itemId === itemId) ?? leases.find((lease) => lease.deviceId === deviceId);

    if (leaseId && !target) {
      throw new SecurityDomainError('Not Found', 'LEASE_NOT_FOUND', 'Playback lease not found or expired.', HTTP_STATUS.NOT_FOUND);
    }
    if (!target) {
      return { schemaVersion: '1.0.0', ok: true, itemId, leaseId: null, expiresAtEpochSec: null, activeStreams: leases.length };
    }

    const expiresAtEpochSec = now + this.config.leaseTtlSec;
    await this.store.putItem({ ...target, ttl: expiresAtEpochSec, lastHeartbeatEpochSec: now });

    return { schemaVersion: '1.0.0', ok: true, itemId, leaseId: target.leaseId, expiresAtEpochSec, activeStreams: leases.length };
  }

  async releaseSession(accountId: string, itemId: string, deviceId: string, leaseId?: string): Promise<OttReleaseSessionResult> {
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

  async verifyPlaybackToken(token: string, options: { checkActiveLease?: boolean } = {}): Promise<VerifiedOttPlaybackToken | null> {
    return verifyOttPlaybackJwt(this.config, this.store, this.cryptoProvider, this.nowEpochSec(), token, options.checkActiveLease);
  }

  async issueOfflineEntitlement(input: OttPlaybackStartInput): Promise<OttOfflineEntitlementGrant> {
    return mintOfflineEntitlementGrant(this.config, this.cryptoProvider, this.nowEpochSec(), input);
  }
}
