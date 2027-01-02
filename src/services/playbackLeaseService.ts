import { createSecurityAuditRecord } from '#src/constants/envelopes';
import {
  BEX_CODES,
  PARTITION_PREFIXES,
  SECURITY_AUDIT_EVENTS,
  SECURITY_AUDIT_SEVERITIES,
  type SecurityAuditSeverity,
} from '#src/constants/security';
import { MS_PER_SECOND } from '#src/constants/time';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { buildCloudFrontSignedCookies, generateOpaqueToken, signJwt, verifyJwt } from '#src/crypto/tokenUtils';
import { BusinessRestrictionError, SecurityDomainError } from '#src/errors/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { PlaybackAuthorizationGrant } from '#src/types/domain';
import type { SecurityAuditRecord } from '#src/types/event';
import { parseAccessTokenClaims, parseStoredLeaseRecord } from './recordParsers.ts';
import { assertPlaybackPolicy, type PlaybackAuthorizeInput, type StoredLeaseRecord } from './serviceHelpers.ts';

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
    const verified = await verifyJwt(input.accessToken, this.crypto, now);
    const claims = verified ? parseAccessTokenClaims(verified.claims) : null;
    if (!claims) throw new SecurityDomainError('Unauthorized', 'INVALID_ACCESS_TOKEN', 'Access token is invalid or expired.', 401);

    const { sub: userId, deviceId, entitlements } = claims;
    assertPlaybackPolicy(input, entitlements, (reason) => {
      this.audit(correlationId, SECURITY_AUDIT_EVENTS.PLAYBACK_BLOCKED, 'INFO', { userId, reason });
    });

    const pk = `${PARTITION_PREFIXES.LEASE}${userId}`;
    const rawLeases = await this.store.queryByPk(pk, 'SESSION#');
    const existingLeases = rawLeases
      .map(parseStoredLeaseRecord)
      .filter((entry): entry is StoredLeaseRecord => entry !== null);
    const sameDeviceLease = existingLeases.find((lease) => lease.deviceId === deviceId);

    if (!sameDeviceLease && existingLeases.length >= entitlements.maxConcurrentStreams) {
      this.audit(correlationId, SECURITY_AUDIT_EVENTS.PLAYBACK_BLOCKED, 'WARN', { userId, reason: BEX_CODES.STREAM_LIMIT_REACHED });
      throw new BusinessRestrictionError(
        BEX_CODES.STREAM_LIMIT_REACHED,
        `Concurrent stream limit (${entitlements.maxConcurrentStreams}) reached.`,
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

    this.audit(correlationId, SECURITY_AUDIT_EVENTS.PLAYBACK_AUTHORIZED, SECURITY_AUDIT_SEVERITIES.INFO, { userId, deviceId, mediaId: input.mediaId, leaseId });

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
    const existing = parseStoredLeaseRecord(await this.store.getItem(pk, sk, true));
    if (!existing) throw new SecurityDomainError('Not Found', 'LEASE_NOT_FOUND', 'Playback lease not found or expired.', 404);

    const expiresAtEpochSec = this.nowEpochSec() + this.config.leaseTtlSec;
    await this.store.putItem({ ...existing, ttl: expiresAtEpochSec });

    return { leaseId, expiresAtEpochSec };
  }

  async releaseLease(userId: string, leaseId: string): Promise<void> {
    await this.store.deleteItem(`${PARTITION_PREFIXES.LEASE}${userId}`, `SESSION#${leaseId}`);
  }

  private audit(correlationId: string, eventType: string, severity: SecurityAuditSeverity, details: Record<string, unknown>): void {
    this.emitAudit(createSecurityAuditRecord({
      timestamp: new Date(this.nowEpochSec() * MS_PER_SECOND).toISOString(),
      correlationId,
      eventType,
      severity,
      details,
    }));
  }
}
