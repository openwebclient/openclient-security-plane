import { createSecurityAuditRecord } from '#src/constants/envelopes';
import {
  DEVICE_ACTIVATION_STATUSES,
  PARTITION_PREFIXES,
  SECURITY_AUDIT_EVENTS,
  SECURITY_AUDIT_SEVERITIES,
  type SecurityAuditSeverity,
} from '#src/constants/security';
import { MS_PER_SECOND } from '#src/constants/time';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { generateOpaqueToken, generateUserCode, sha256Hex } from '#src/crypto/tokenUtils';
import {
  ACTIVATION_AUDIT_ACTIONS,
  listActivationAuditEntries, type ActivationAuditEntry, type HardenedDeviceActivationResult,
  type QrVerificationResult, type RevokeDeviceActivationInput, type RevokeDeviceActivationResult,
  type StartHardenedActivationInput, type VerifyQrActivationInput,
} from '#src/deviceActivation/index';
import { SecurityDomainError } from '#src/errors/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { DeviceAuthorizationRecord, IssuedTokenPair, UserEntitlements } from '#src/types/domain';
import type { SecurityAuditRecord } from '#src/types/event';
import { issueTokenGeneration, validateAndConsumeDeviceCode } from './activationCodeExchange.ts';
import { recordActivationAudit, revokeActivation, startHardenedActivation, verifyQrActivation, type HardeningContext } from './deviceActivationHardening.ts';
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
      deviceCode, userCode, verificationUri: this.config.verificationUri,
      verificationUriComplete: `${this.config.verificationUri}?user_code=${encodeURIComponent(userCode)}`,
      deviceId, clientClass, status: DEVICE_ACTIVATION_STATUSES.PENDING, expiresAtEpochSec, intervalSec: 5,
    };

    await this.store.putItem({ pk: `${PARTITION_PREFIXES.DEVICE}${deviceCode}`, sk: 'META', ttl: expiresAtEpochSec, ...record });
    await this.store.putItem({ pk: `${PARTITION_PREFIXES.USER_CODE}${userCode}`, sk: 'LINK', ttl: expiresAtEpochSec, deviceCode });

    this.audit(correlationId, SECURITY_AUDIT_EVENTS.DEVICE_AUTH_STARTED, SECURITY_AUDIT_SEVERITIES.INFO, { deviceId, clientClass });
    return record;
  }

  async startHardenedDeviceAuthorization(input: StartHardenedActivationInput, correlationId: string): Promise<HardenedDeviceActivationResult> {
    return startHardenedActivation(this.hardeningContext(), input, correlationId);
  }

  async verifyQrActivationToken(input: VerifyQrActivationInput, correlationId: string): Promise<QrVerificationResult> {
    return verifyQrActivation(this.hardeningContext(), input, correlationId);
  }

  async revokeDeviceAuthorization(input: RevokeDeviceActivationInput, correlationId: string): Promise<RevokeDeviceActivationResult> {
    return revokeActivation(this.hardeningContext(), input, correlationId);
  }

  async getActivationAuditTrail(challengeId: string): Promise<ReadonlyArray<ActivationAuditEntry>> {
    return listActivationAuditEntries(this.store, challengeId);
  }

  async approveDeviceAuthorization(
    userCode: string, userId: string, entitlements: UserEntitlements, approve: boolean, correlationId: string,
  ): Promise<DeviceAuthorizationRecord> {
    const link = parseDeviceCodeLink(await this.store.getItem(`${PARTITION_PREFIXES.USER_CODE}${userCode.trim().toUpperCase()}`, 'LINK', true));
    if (!link) throw new SecurityDomainError('Not Found', 'DEVICE_CODE_NOT_FOUND', 'Device activation code expired or invalid.', 404);

    const existing = parseStoredDeviceRecord(await this.store.getItem(`${PARTITION_PREFIXES.DEVICE}${link.deviceCode}`, 'META', true));
    if (!existing) throw new SecurityDomainError('Not Found', 'DEVICE_CODE_NOT_FOUND', 'Device activation code expired.', 404);
    if (existing.status === DEVICE_ACTIVATION_STATUSES.REVOKED) throw new SecurityDomainError('Forbidden', 'DEVICE_ACTIVATION_REVOKED', 'Device activation challenge has been revoked.', 403);

    const updated: StoredDeviceRecord = {
      ...existing,
      status: approve ? DEVICE_ACTIVATION_STATUSES.APPROVED : DEVICE_ACTIVATION_STATUSES.DENIED,
      userId,
      entitlements,
    };
    await this.store.putItem(updated);

    this.audit(correlationId, SECURITY_AUDIT_EVENTS.DEVICE_AUTH_APPROVED, SECURITY_AUDIT_SEVERITIES.INFO, { userId, deviceId: existing.deviceId, approved: approve });
    return updated;
  }

  async exchangeDeviceCode(
    deviceCode: string, correlationId: string,
    options?: { deviceFingerprint?: string | Readonly<Record<string, unknown>> | undefined; clientIp?: string | undefined },
  ): Promise<IssuedTokenPair> {
    const ctx = this.hardeningContext();
    const grant = await validateAndConsumeDeviceCode(ctx, deviceCode, correlationId, options);
    const pair = await this.issueGeneration(generateOpaqueToken(16), grant.userId, grant.deviceId, grant.entitlements, 1, []);

    if (grant.challengeId) {
      await recordActivationAudit(ctx, {
        challengeId: grant.challengeId, deviceId: grant.deviceId, action: ACTIVATION_AUDIT_ACTIONS.CODE_EXCHANGED, severity: SECURITY_AUDIT_SEVERITIES.INFO,
        correlationId, auditEventType: SECURITY_AUDIT_EVENTS.TOKEN_ISSUED,
        clientIp: options?.clientIp, fingerprintHash: grant.fingerprintHash,
      });
    } else {
      this.audit(correlationId, SECURITY_AUDIT_EVENTS.TOKEN_ISSUED, SECURITY_AUDIT_SEVERITIES.INFO, { userId: grant.userId, deviceId: grant.deviceId, familyId: pair.familyId });
    }
    return pair;
  }

  async rotateRefreshToken(familyId: string, refreshToken: string, correlationId: string): Promise<IssuedTokenPair> {
    const family = parseStoredTokenFamily(await this.store.getItem(`${PARTITION_PREFIXES.TOKEN_FAMILY}${familyId}`, 'FAMILY', true));
    if (!family) throw new SecurityDomainError('Unauthorized', 'INVALID_REFRESH_TOKEN', 'Refresh token family not found.', 401);

    const presentedHash = sha256Hex(refreshToken);
    if (family.revoked || family.previousTokenHashes.includes(presentedHash)) {
      await this.store.putItem({ ...family, revoked: true });
      this.audit(correlationId, SECURITY_AUDIT_EVENTS.TOKEN_REUSE_DETECTED, SECURITY_AUDIT_SEVERITIES.HIGH, { familyId, userId: family.userId, deviceId: family.deviceId });
      throw new SecurityDomainError('Security Violation', 'TOKEN_REUSE_REVOKED', 'Refresh token replay detected; token family revoked.', 401);
    }

    if (family.activeTokenHash !== presentedHash) throw new SecurityDomainError('Unauthorized', 'INVALID_REFRESH_TOKEN', 'Refresh token signature mismatch.', 401);

    const next = await this.issueGeneration(familyId, family.userId, family.deviceId, family.entitlements, family.generation + 1, [...family.previousTokenHashes, family.activeTokenHash]);
    this.audit(correlationId, SECURITY_AUDIT_EVENTS.TOKEN_ROTATED, SECURITY_AUDIT_SEVERITIES.INFO, { familyId, userId: family.userId, generation: next.generation });
    return next;
  }

  private async issueGeneration(
    familyId: string, userId: string, deviceId: string, entitlements: UserEntitlements, generation: number, previousTokenHashes: string[],
  ): Promise<IssuedTokenPair> {
    return issueTokenGeneration(this.config, this.store, this.crypto, this.nowEpochSec, {
      familyId, userId, deviceId, entitlements, generation, previousTokenHashes,
    });
  }

  private hardeningContext(): HardeningContext {
    return { config: this.config, store: this.store, crypto: this.crypto, nowEpochSec: this.nowEpochSec, emitAudit: this.emitAudit };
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
