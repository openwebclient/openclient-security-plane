import { PARTITION_PREFIXES, SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { generateOpaqueToken, generateUserCode, sha256Hex, signJwt } from '#src/crypto/tokenUtils';
import { SecurityDomainError } from '#src/errors/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { DeviceAuthorizationRecord, IssuedTokenPair, UserEntitlements } from '#src/types/domain';
import type { SecurityAuditRecord } from '#src/types/event';
import { parseDeviceCodeLink, parseStoredDeviceRecord, parseStoredTokenFamily } from './deviceRecordParsers.ts';
import type { StoredDeviceRecord } from './serviceHelpers.ts';

/**
 * Manages RFC 8628 device activation codes and OAuth 2.1 rotating refresh-token
 * families with automatic replay detection and family-wide revocation.
 */
export class DeviceAuthService {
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

  async startDeviceAuthorization(deviceId: string, clientClass: string, correlationId: string): Promise<DeviceAuthorizationRecord> {
    const expiresAtEpochSec = this.nowEpochSec() + this.config.deviceCodeTtlSec;
    const deviceCode = generateOpaqueToken(24);
    const userCode = generateUserCode();

    const record: DeviceAuthorizationRecord = {
      deviceCode,
      userCode,
      verificationUri: this.config.verificationUri,
      verificationUriComplete: `${this.config.verificationUri}?user_code=${encodeURIComponent(userCode)}`,
      deviceId,
      clientClass,
      status: 'PENDING',
      expiresAtEpochSec,
      intervalSec: 5,
    };

    await this.store.putItem({ pk: `${PARTITION_PREFIXES.DEVICE}${deviceCode}`, sk: 'META', ttl: expiresAtEpochSec, ...record });
    await this.store.putItem({ pk: `${PARTITION_PREFIXES.USER_CODE}${userCode}`, sk: 'LINK', ttl: expiresAtEpochSec, deviceCode });

    this.audit(correlationId, SECURITY_AUDIT_EVENTS.DEVICE_AUTH_STARTED, 'INFO', { deviceId, clientClass });
    return record;
  }

  async approveDeviceAuthorization(
    userCode: string,
    userId: string,
    entitlements: UserEntitlements,
    approve: boolean,
    correlationId: string,
  ): Promise<DeviceAuthorizationRecord> {
    const link = parseDeviceCodeLink(await this.store.getItem(`${PARTITION_PREFIXES.USER_CODE}${userCode.trim().toUpperCase()}`, 'LINK', true));
    if (!link) throw new SecurityDomainError('Not Found', 'DEVICE_CODE_NOT_FOUND', 'Device activation code expired or invalid.', 404);

    const existing = parseStoredDeviceRecord(await this.store.getItem(`${PARTITION_PREFIXES.DEVICE}${link.deviceCode}`, 'META', true));
    if (!existing) throw new SecurityDomainError('Not Found', 'DEVICE_CODE_NOT_FOUND', 'Device activation code expired.', 404);

    const updated: StoredDeviceRecord = { ...existing, status: approve ? 'APPROVED' : 'DENIED', userId, entitlements };
    await this.store.putItem(updated);

    this.audit(correlationId, SECURITY_AUDIT_EVENTS.DEVICE_AUTH_APPROVED, 'INFO', { userId, deviceId: existing.deviceId, approved: approve });
    return updated;
  }

  async exchangeDeviceCode(deviceCode: string, correlationId: string): Promise<IssuedTokenPair> {
    const pk = `${PARTITION_PREFIXES.DEVICE}${deviceCode}`;
    const record = parseStoredDeviceRecord(await this.store.getItem(pk, 'META', true));
    if (!record) throw new SecurityDomainError('Invalid Grant', 'EXPIRED_TOKEN', 'Device code expired or unknown.', 400);
    if (record.status === 'PENDING') throw new SecurityDomainError('Authorization Pending', 'AUTHORIZATION_PENDING', 'User has not yet approved the device.', 428);

    if (record.status === 'DENIED' || !record.userId || !record.entitlements) {
      await this.store.deleteItem(pk, 'META');
      throw new SecurityDomainError('Access Denied', 'ACCESS_DENIED', 'Device authorization was denied.', 403);
    }

    await this.store.deleteItem(pk, 'META');
    const pair = await this.issueGeneration(generateOpaqueToken(16), record.userId, record.deviceId, record.entitlements, 1, []);

    this.audit(correlationId, SECURITY_AUDIT_EVENTS.TOKEN_ISSUED, 'INFO', { userId: record.userId, deviceId: record.deviceId, familyId: pair.familyId });
    return pair;
  }

  async rotateRefreshToken(familyId: string, refreshToken: string, correlationId: string): Promise<IssuedTokenPair> {
    const family = parseStoredTokenFamily(await this.store.getItem(`${PARTITION_PREFIXES.TOKEN_FAMILY}${familyId}`, 'FAMILY', true));
    if (!family) throw new SecurityDomainError('Unauthorized', 'INVALID_REFRESH_TOKEN', 'Refresh token family not found.', 401);

    const presentedHash = sha256Hex(refreshToken);

    if (family.revoked || family.previousTokenHashes.includes(presentedHash)) {
      await this.store.putItem({ ...family, revoked: true });
      this.audit(correlationId, SECURITY_AUDIT_EVENTS.TOKEN_REUSE_DETECTED, 'HIGH', { familyId, userId: family.userId, deviceId: family.deviceId });
      throw new SecurityDomainError('Security Violation', 'TOKEN_REUSE_REVOKED', 'Refresh token replay detected; token family revoked.', 401);
    }

    if (family.activeTokenHash !== presentedHash) throw new SecurityDomainError('Unauthorized', 'INVALID_REFRESH_TOKEN', 'Refresh token signature mismatch.', 401);

    const next = await this.issueGeneration(familyId, family.userId, family.deviceId, family.entitlements, family.generation + 1, [...family.previousTokenHashes, family.activeTokenHash]);
    this.audit(correlationId, SECURITY_AUDIT_EVENTS.TOKEN_ROTATED, 'INFO', { familyId, userId: family.userId, generation: next.generation });
    return next;
  }

  private async issueGeneration(
    familyId: string,
    userId: string,
    deviceId: string,
    entitlements: UserEntitlements,
    generation: number,
    previousTokenHashes: string[],
  ): Promise<IssuedTokenPair> {
    const now = this.nowEpochSec();
    const refreshToken = generateOpaqueToken(32);
    const accessToken = await signJwt({ iss: this.config.issuer, aud: this.config.audience, sub: userId, deviceId, familyId, entitlements, iat: now, exp: now + this.config.accessTokenTtlSec }, this.crypto);

    await this.store.putItem({
      pk: `${PARTITION_PREFIXES.TOKEN_FAMILY}${familyId}`,
      sk: 'FAMILY',
      ttl: now + this.config.refreshTokenTtlSec,
      familyId, userId, deviceId, entitlements, generation,
      activeTokenHash: sha256Hex(refreshToken),
      previousTokenHashes,
      revoked: false,
    });

    return { accessToken, refreshToken, tokenType: 'Bearer', expiresInSec: this.config.accessTokenTtlSec, familyId, generation };
  }

  private audit(correlationId: string, eventType: string, severity: 'INFO' | 'WARN' | 'HIGH', details: Record<string, unknown>): void {
    this.emitAudit({ timestamp: new Date(this.nowEpochSec() * 1000).toISOString(), correlationId, eventType, severity, details });
  }
}
