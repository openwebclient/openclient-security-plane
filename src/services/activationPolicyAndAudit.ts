import { createSecurityAuditRecord } from '#src/constants/envelopes';
import { SECURITY_AUDIT_EVENTS, SECURITY_AUDIT_SEVERITIES, type SecurityAuditSeverity } from '#src/constants/security';
import { MS_PER_SECOND } from '#src/constants/time';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import {
  ACTIVATION_AUDIT_ACTIONS,
  appendActivationAuditEntry,
  checkAndIncrementRateLimit,
  DEFAULT_DEVICE_ACTIVATION_POLICY,
  DEVICE_ACTIVATION_LIMITS,
  DEVICE_ACTIVATION_SCHEMA_VERSION,
  generateActivationSecret,
  hashIpAddress,
  type ActivationAuditAction,
  type ActivationAuditEntry,
  type DeviceActivationPolicy,
} from '#src/deviceActivation/index';
import { SecurityDomainError } from '#src/errors/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { SecurityAuditRecord } from '#src/types/event';

/** Dependencies required by `deviceActivationHardening` helper functions. */
export interface HardeningContext {
  readonly config: SecurityPlaneConfig;
  readonly store: DynamoDocumentStore;
  readonly crypto: KmsCryptoProvider;
  readonly nowEpochSec: () => number;
  readonly emitAudit: (record: SecurityAuditRecord) => void;
}

/** Resolves effective device activation policy clamped within security bounds. */
export function resolveActivationPolicy(
  config: SecurityPlaneConfig,
  override?: Partial<DeviceActivationPolicy>,
): DeviceActivationPolicy {
  const baseCodeTtl = override?.codeTtlSec ?? config.deviceCodeTtlSec ?? DEFAULT_DEVICE_ACTIVATION_POLICY.codeTtlSec;
  const clampedTtl = Math.min(
    DEVICE_ACTIVATION_LIMITS.maxCodeTtlSec,
    Math.max(DEVICE_ACTIVATION_LIMITS.minCodeTtlSec, baseCodeTtl),
  );

  return {
    codeTtlSec: clampedTtl,
    qrTtlSec: override?.qrTtlSec ?? clampedTtl,
    rateLimitWindowSec: override?.rateLimitWindowSec ?? DEFAULT_DEVICE_ACTIVATION_POLICY.rateLimitWindowSec,
    maxIpAttemptsPerWindow: override?.maxIpAttemptsPerWindow ?? DEFAULT_DEVICE_ACTIVATION_POLICY.maxIpAttemptsPerWindow,
    maxDeviceAttemptsPerWindow: override?.maxDeviceAttemptsPerWindow ?? DEFAULT_DEVICE_ACTIVATION_POLICY.maxDeviceAttemptsPerWindow,
    requireFingerprint: override?.requireFingerprint ?? DEFAULT_DEVICE_ACTIVATION_POLICY.requireFingerprint,
  };
}

/** Records a sanitized activation audit entry in DynamoDB and emits a structured security audit event. */
export async function recordActivationAudit(
  ctx: HardeningContext,
  params: {
    challengeId: string;
    deviceId: string;
    action: ActivationAuditAction;
    severity: SecurityAuditSeverity;
    correlationId: string;
    auditEventType: string;
    clientIp?: string | undefined;
    fingerprintHash?: string | undefined;
    reason?: string | undefined;
    ttlEpochSec?: number | undefined;
  },
): Promise<void> {
  const now = ctx.nowEpochSec();
  const entry: ActivationAuditEntry = {
    schemaVersion: DEVICE_ACTIVATION_SCHEMA_VERSION,
    auditId: generateActivationSecret(12),
    challengeId: params.challengeId,
    deviceId: params.deviceId,
    action: params.action,
    severity: params.severity,
    ...(params.clientIp ? { actorIpHash: hashIpAddress(params.clientIp) } : {}),
    ...(params.fingerprintHash ? { fingerprintHash: params.fingerprintHash } : {}),
    timestamp: new Date(now * MS_PER_SECOND).toISOString(),
    correlationId: params.correlationId,
    ...(params.reason ? { reason: params.reason } : {}),
  };

  await appendActivationAuditEntry(ctx.store, entry, params.ttlEpochSec ?? now + 86_400);
  ctx.emitAudit(createSecurityAuditRecord({
    timestamp: entry.timestamp,
    correlationId: params.correlationId,
    eventType: params.auditEventType,
    severity: params.severity,
    details: {
      challengeId: params.challengeId,
      deviceId: params.deviceId,
      action: params.action,
      ...(entry.actorIpHash ? { actorIpHash: entry.actorIpHash } : {}),
      ...(entry.fingerprintHash ? { fingerprintHash: entry.fingerprintHash } : {}),
      ...(entry.reason ? { reason: entry.reason } : {}),
    },
  }));
}

/** Enforces per-IP and per-device rate limits, throwing `429 RATE_LIMIT_EXCEEDED` with `retryAfterSeconds`. */
export async function enforceActivationRateLimits(
  ctx: HardeningContext,
  params: {
    deviceId: string;
    clientIp?: string | undefined;
    challengeId?: string | undefined;
    correlationId: string;
    policyOverride?: Partial<DeviceActivationPolicy> | undefined;
  },
): Promise<void> {
  const policy = resolveActivationPolicy(ctx.config, params.policyOverride);
  const now = ctx.nowEpochSec();

  if (params.clientIp) {
    const ipDecision = await checkAndIncrementRateLimit(
      ctx.store, 'ip', params.clientIp, policy.maxIpAttemptsPerWindow, policy.rateLimitWindowSec, now,
    );
    if (!ipDecision.allowed) {
      await recordActivationAudit(ctx, {
        challengeId: params.challengeId ?? 'rate-limit',
        deviceId: params.deviceId,
        action: ACTIVATION_AUDIT_ACTIONS.RATE_LIMITED,
        severity: SECURITY_AUDIT_SEVERITIES.WARN,
        correlationId: params.correlationId,
        auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_RATE_LIMITED,
        clientIp: params.clientIp,
        reason: 'IP_RATE_LIMIT_EXCEEDED',
      });
      throw new SecurityDomainError(
        'Too Many Requests', 'RATE_LIMIT_EXCEEDED',
        'Too many device activation attempts from this IP address.', 429, ipDecision.retryAfterSeconds,
      );
    }
  }

  const deviceDecision = await checkAndIncrementRateLimit(
    ctx.store, 'device', params.deviceId, policy.maxDeviceAttemptsPerWindow, policy.rateLimitWindowSec, now,
  );
  if (!deviceDecision.allowed) {
    await recordActivationAudit(ctx, {
      challengeId: params.challengeId ?? 'rate-limit',
      deviceId: params.deviceId,
      action: ACTIVATION_AUDIT_ACTIONS.RATE_LIMITED,
      severity: 'WARN',
      correlationId: params.correlationId,
      auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_RATE_LIMITED,
      clientIp: params.clientIp,
      reason: 'DEVICE_RATE_LIMIT_EXCEEDED',
    });
    throw new SecurityDomainError(
      'Too Many Requests', 'RATE_LIMIT_EXCEEDED',
      'Too many device activation attempts for this device.', 429, deviceDecision.retryAfterSeconds,
    );
  }
}
