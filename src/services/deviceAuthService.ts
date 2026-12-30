import { PARTITION_PREFIXES, SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { generateOpaqueToken, generateUserCode, sha256Hex, signJwt } from '#src/crypto/tokenUtils';
import {
  constantTimeEqual,
  listActivationAuditEntries,
  normalizeAndHashFingerprint,
  type ActivationAuditEntry,
  type HardenedDeviceActivationResult,
  type QrVerificationResult,
  type RevokeDeviceActivationInput,
  type RevokeDeviceActivationResult,
  type StartHardenedActivationInput,
  type VerifyQrActivationInput,
} from '#src/deviceActivation/index';
import { SecurityDomainError } from '#src/errors/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { DeviceAuthorizationRecord, IssuedTokenPair, UserEntitlements } from '#src/types/domain';
import type { SecurityAuditRecord } from '#src/types/event';
import {
  enforceActivationRateLimits,
  recordActivationAudit,
  revokeActivation,
  startHardenedActivation,
  verifyQrActivation,
  type HardeningContext,
} from './deviceActivationHardening.ts';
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

  async startHardenedDeviceAuthorization(
    input: StartHardenedActivationInput,
    correlationId: string,
  ): Promise<HardenedDeviceActivationResult> {
    return startHardenedActivation(this.hardeningContext(), input, correlationId);
  }

  async verifyQrActivationToken(
    input: VerifyQrActivationInput,
    correlationId: string,
  ): Promise<QrVerificationResult> {
    return verifyQrActivation(this.hardeningContext(), input, correlationId);
  }

  async revokeDeviceAuthorization(
    input: RevokeDeviceActivationInput,
    correlationId: string,
  ): Promise<RevokeDeviceActivationResult> {
    return revokeActivation(this.hardeningContext(), input, correlationId);
  }

  async getActivationAuditTrail(challengeId: string): Promise<ReadonlyArray<ActivationAuditEntry>> {
    return listActivationAuditEntries(this.store, challengeId);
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
    if (existing.status === 'REVOKED') throw new SecurityDomainError('Forbidden', 'DEVICE_ACTIVATION_REVOKED', 'Device activation challenge has been revoked.', 403);

    const updated: StoredDeviceRecord = { ...existing, status: approve ? 'APPROVED' : 'DENIED', userId, entitlements };
    await this.store.putItem(updated);

    this.audit(correlationId, SECURITY_AUDIT_EVENTS.DEVICE_AUTH_APPROVED, 'INFO', { userId, deviceId: existing.deviceId, approved: approve });
    return updated;
  }

  async exchangeDeviceCode(
    deviceCode: string,
    correlationId: string,
    options?: { deviceFingerprint?: string | Readonly<Record<string, unknown>> | undefined; clientIp?: string | undefined },
  ): Promise<IssuedTokenPair> {
    const pk = `${PARTITION_PREFIXES.DEVICE}${deviceCode}`;
    const record = parseStoredDeviceRecord(await this.store.getItem(pk, 'META', true));
    if (!record || !constantTimeEqual(record.deviceCode, deviceCode)) {
      throw new SecurityDomainError('Invalid Grant', 'EXPIRED_TOKEN', 'Device code expired or unknown.', 400);
    }

    if (options?.clientIp) {
      await enforceActivationRateLimits(this.hardeningContext(), {
        deviceId: record.deviceId,
        clientIp: options.clientIp,
        challengeId: record.challengeId,
        correlationId,
      });
    }

    if (record.status === 'REVOKED') {
      throw new SecurityDomainError('Forbidden', 'DEVICE_ACTIVATION_REVOKED', 'Device activation challenge has been revoked.', 403);
    }

    if (record.status === 'PENDING') throw new SecurityDomainError('Authorization Pending', 'AUTHORIZATION_PENDING', 'User has not yet approved the device.', 428);

    if (record.status === 'DENIED' || !record.userId || !record.entitlements) {
      await this.store.deleteItem(pk, 'META');
      throw new SecurityDomainError('Access Denied', 'ACCESS_DENIED', 'Device authorization was denied.', 403);
    }

    if (record.fingerprintHash) {
      const presented = options?.deviceFingerprint ? normalizeAndHashFingerprint(options.deviceFingerprint) : null;
      if (!presented || !constantTimeEqual(record.fingerprintHash, presented.fingerprintHash)) {
        await recordActivationAudit(this.hardeningContext(), {
          challengeId: record.challengeId ?? deviceCode,
          deviceId: record.deviceId,
          action: 'FINGERPRINT_MISMATCH',
          severity: 'HIGH',
          correlationId,
          auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_FINGERPRINT_MISMATCH,
          clientIp: options?.clientIp,
          fingerprintHash: presented?.fingerprintHash,
          reason: presented ? 'FINGERPRINT_HASH_MISMATCH' : 'MISSING_FINGERPRINT',
        });
        throw new SecurityDomainError('Forbidden', 'DEVICE_FINGERPRINT_MISMATCH', 'Device fingerprint does not match the activation challenge.', 403);
      }
    }

    await this.store.deleteItem(pk, 'META');
    await this.store.deleteItem(`${PARTITION_PREFIXES.USER_CODE}${record.userCode}`, 'LINK');
    const pair = await this.issueGeneration(generateOpaqueToken(16), record.userId, record.deviceId, record.entitlements, 1, []);

    if (record.challengeId) {
      await recordActivationAudit(this.hardeningContext(), {
        challengeId: record.challengeId,
        deviceId: record.deviceId,
        action: 'CODE_EXCHANGED',
        severity: 'INFO',
        correlationId,
        auditEventType: SECURITY_AUDIT_EVENTS.TOKEN_ISSUED,
        clientIp: options?.clientIp,
        fingerprintHash: record.fingerprintHash,
      });
    } else {
      this.audit(correlationId, SECURITY_AUDIT_EVENTS.TOKEN_ISSUED, 'INFO', { userId: record.userId, deviceId: record.deviceId, familyId: pair.familyId });
    }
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

  private hardeningContext(): HardeningContext {
    return {
      config: this.config,
      store: this.store,
      crypto: this.crypto,
      nowEpochSec: this.nowEpochSec,
      emitAudit: this.emitAudit,
    };
  }

  private audit(correlationId: string, eventType: string, severity: 'INFO' | 'WARN' | 'HIGH', details: Record<string, unknown>): void {
    this.emitAudit({ timestamp: new Date(this.nowEpochSec() * 1000).toISOString(), correlationId, eventType, severity, details });
  }
}
