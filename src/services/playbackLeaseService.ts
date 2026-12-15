import { BEX_CODES, PARTITION_PREFIXES, SECURITY_AUDIT_EVENTS } from '../constants/security.ts';
import type { KmsCryptoProvider } from '../crypto/kmsSigner.ts';
import { buildCloudFrontSignedCookies, generateOpaqueToken, signJwt, verifyJwt } from '../crypto/tokenUtils.ts';
import type { DynamoDocumentStore } from '../storage/dynamoClient.ts';
import type { SecurityPlaneConfig } from '../types/config.ts';
import type { PlaybackAuthorizationGrant } from '../types/domain.ts';
import { BusinessRestrictionError, SecurityDomainError } from '../types/errors/index.ts';
import type { SecurityAuditRecord } from '../types/event.ts';
import {
  assertPlaybackPolicy,
  type AccessTokenClaims,
  type PlaybackAuthorizeInput,
  type StoredLeaseRecord,
} from './serviceHelpers.ts';

export type { PlaybackAuthorizeInput };

/**
 * Enforces authoritative playback entitlements, DynamoDB TTL stream concurrency leases,
 * KMS-signed playback/DRM tokens, and CloudFront signed edge cookies.
 */
export class PlaybackLeaseService {
  private readonly config: SecurityPlaneConfig;
  private readonly store: DynamoDocumentStore;
  private readonly crypto: KmsCryptoProvider;
  private readonly nowEpochSec: () => number;
  private readonly emitAudit: (record: SecurityAuditRecord) => void;

  constructor(
    config: SecurityPlaneConfig,
    store: DynamoDocumentStore,
    crypto: KmsCryptoProvider,
    nowEpochSec: () => number,
    emitAudit: (record: SecurityAuditRecord) => void,
  ) {
    this.config = config;
    this.store = store;
    this.crypto = crypto;
    this.nowEpochSec = nowEpochSec;
    this.emitAudit = emitAudit;
  }

  async authorizePlayback(input: PlaybackAuthorizeInput, correlationId: string): Promise<PlaybackAuthorizationGrant> {
    const now = this.nowEpochSec();
    const verified = await verifyJwt<AccessTokenClaims>(input.accessToken, this.crypto, now);
    if (!verified) throw new SecurityDomainError('Unauthorized', 'INVALID_ACCESS_TOKEN', 'Access token is invalid or expired.', 401);

    const { sub: userId, deviceId, entitlements } = verified.claims;
    assertPlaybackPolicy(input, entitlements, (reason) => {
      this.audit(correlationId, SECURITY_AUDIT_EVENTS.PLAYBACK_BLOCKED, 'INFO', { userId, reason });
    });

    const pk = `${PARTITION_PREFIXES.LEASE}${userId}`;
    const existingLeases = await this.store.queryByPk<StoredLeaseRecord>(pk, 'SESSION#');
    const sameDeviceLease = existingLeases.find((lease) => lease.deviceId === deviceId);

    if (!sameDeviceLease && existingLeases.length >= entitlements.maxConcurrentStreams) {
      this.audit(correlationId, SECURITY_AUDIT_EVENTS.PLAYBACK_BLOCKED, 'WARN', { userId, reason: BEX_CODES.STREAM_LIMIT_REACHED });
      throw new BusinessRestrictionError(
        BEX_CODES.STREAM_LIMIT_REACHED,
        `Concurrent stream limit (${entitlements.maxConcurrentStreams}) reached.`,
        429,
      );
    }

    const leaseId = sameDeviceLease?.leaseId ?? generateOpaqueToken(16);
    const tokenExpires = now + this.config.playbackTokenTtlSec;

    await this.store.putItem({ pk, sk: `SESSION#${leaseId}`, ttl: now + this.config.leaseTtlSec, leaseId, userId, deviceId, mediaId: input.mediaId });

    const playbackToken = await signJwt(
      { iss: this.config.issuer, aud: 'openclient-playback-edge', sub: userId, deviceId, mediaId: input.mediaId, leaseId, iat: now, exp: tokenExpires },
      this.crypto,
    );
    const drmLicenseToken = await signJwt(
      { iss: this.config.issuer, aud: 'openclient-drm-license', sub: userId, mediaId: input.mediaId, leaseId, iat: now, exp: tokenExpires },
      this.crypto,
    );

    const resourcePattern = `${this.config.cloudfrontDomain}/media/${encodeURIComponent(input.mediaId)}/*`;
    const cloudfrontCookies = await buildCloudFrontSignedCookies(resourcePattern, tokenExpires, this.config.cloudfrontKeyPairId, this.crypto);
    const activeLeaseCount = sameDeviceLease ? existingLeases.length : existingLeases.length + 1;

    this.audit(correlationId, SECURITY_AUDIT_EVENTS.PLAYBACK_AUTHORIZED, 'INFO', { userId, deviceId, mediaId: input.mediaId, leaseId });

    return {
      leaseId,
      mediaId: input.mediaId,
      playbackToken,
      drmLicenseToken,
      signedManifestUrl: `${this.config.cloudfrontDomain}/media/${encodeURIComponent(input.mediaId)}/master.m3u8?Policy=${cloudfrontCookies['CloudFront-Policy']}`,
      cloudfrontCookies,
      expiresAtEpochSec: tokenExpires,
      activeLeaseCount,
      maxConcurrentStreams: entitlements.maxConcurrentStreams,
    };
  }

  async heartbeatLease(userId: string, leaseId: string): Promise<{ leaseId: string; expiresAtEpochSec: number }> {
    const pk = `${PARTITION_PREFIXES.LEASE}${userId}`;
    const sk = `SESSION#${leaseId}`;
    const existing = await this.store.getItem<StoredLeaseRecord>(pk, sk, true);
    if (!existing) throw new SecurityDomainError('Not Found', 'LEASE_NOT_FOUND', 'Playback lease not found or expired.', 404);

    const expiresAtEpochSec = this.nowEpochSec() + this.config.leaseTtlSec;
    await this.store.putItem({ ...existing, ttl: expiresAtEpochSec });

    return { leaseId, expiresAtEpochSec };
  }

  async releaseLease(userId: string, leaseId: string): Promise<void> {
    await this.store.deleteItem(`${PARTITION_PREFIXES.LEASE}${userId}`, `SESSION#${leaseId}`);
  }

  private audit(correlationId: string, eventType: string, severity: 'INFO' | 'WARN' | 'HIGH', details: Record<string, unknown>): void {
    this.emitAudit({ timestamp: new Date(this.nowEpochSec() * 1000).toISOString(), correlationId, eventType, severity, details });
  }
}
