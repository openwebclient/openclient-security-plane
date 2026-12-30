import { PARTITION_PREFIXES, SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { generateUserCode } from '#src/crypto/tokenUtils';
import {
  appendActivationAuditEntry,
  checkAndIncrementRateLimit,
  constantTimeEqual,
  consumeQrNonceOnce,
  DEFAULT_DEVICE_ACTIVATION_POLICY,
  DEVICE_ACTIVATION_LIMITS,
  DEVICE_ACTIVATION_SCHEMA_VERSION,
  generateActivationSecret,
  hashIpAddress,
  normalizeAndHashFingerprint,
  signQrActivationPayload,
  verifyQrActivationPayload,
  type ActivationAuditAction,
  type ActivationAuditEntry,
  type DeviceActivationPolicy,
  type HardenedDeviceActivationResult,
  type QrActivationPayload,
  type QrVerificationResult,
  type RevokeDeviceActivationInput,
  type RevokeDeviceActivationResult,
  type StartHardenedActivationInput,
  type VerifyQrActivationInput,
} from '#src/deviceActivation/index';
import { SecurityDomainError } from '#src/errors/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { SecurityAuditRecord } from '#src/types/event';
import { parseDeviceCodeLink, parseStoredDeviceRecord } from './deviceRecordParsers.ts';

/** Dependencies required by `deviceActivationHardening` helper functions. */
export interface HardeningContext {
  readonly config: SecurityPlaneConfig;
  readonly store: DynamoDocumentStore;
  readonly crypto: KmsCryptoProvider;
  readonly nowEpochSec: () => number;
  readonly emitAudit: (record: SecurityAuditRecord) => void;
}

function resolvePolicy(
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
    severity: 'INFO' | 'WARN' | 'HIGH';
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
    timestamp: new Date(now * 1000).toISOString(),
    correlationId: params.correlationId,
    ...(params.reason ? { reason: params.reason } : {}),
  };

  await appendActivationAuditEntry(ctx.store, entry, params.ttlEpochSec ?? now + 86_400);
  ctx.emitAudit({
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
  });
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
  const policy = resolvePolicy(ctx.config, params.policyOverride);
  const now = ctx.nowEpochSec();

  if (params.clientIp) {
    const ipDecision = await checkAndIncrementRateLimit(
      ctx.store,
      'ip',
      params.clientIp,
      policy.maxIpAttemptsPerWindow,
      policy.rateLimitWindowSec,
      now,
    );
    if (!ipDecision.allowed) {
      await recordActivationAudit(ctx, {
        challengeId: params.challengeId ?? 'rate-limit',
        deviceId: params.deviceId,
        action: 'RATE_LIMITED',
        severity: 'WARN',
        correlationId: params.correlationId,
        auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_RATE_LIMITED,
        clientIp: params.clientIp,
        reason: 'IP_RATE_LIMIT_EXCEEDED',
      });
      throw new SecurityDomainError(
        'Too Many Requests',
        'RATE_LIMIT_EXCEEDED',
        'Too many device activation attempts from this IP address.',
        429,
        ipDecision.retryAfterSeconds,
      );
    }
  }

  const deviceDecision = await checkAndIncrementRateLimit(
    ctx.store,
    'device',
    params.deviceId,
    policy.maxDeviceAttemptsPerWindow,
    policy.rateLimitWindowSec,
    now,
  );
  if (!deviceDecision.allowed) {
    await recordActivationAudit(ctx, {
      challengeId: params.challengeId ?? 'rate-limit',
      deviceId: params.deviceId,
      action: 'RATE_LIMITED',
      severity: 'WARN',
      correlationId: params.correlationId,
      auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_RATE_LIMITED,
      clientIp: params.clientIp,
      reason: 'DEVICE_RATE_LIMIT_EXCEEDED',
    });
    throw new SecurityDomainError(
      'Too Many Requests',
      'RATE_LIMIT_EXCEEDED',
      'Too many device activation attempts for this device.',
      429,
      deviceDecision.retryAfterSeconds,
    );
  }
}

/** Starts a hardened device activation challenge with fingerprint binding and ES256 signed QR payload. */
export async function startHardenedActivation(
  ctx: HardeningContext,
  input: StartHardenedActivationInput,
  correlationId: string,
): Promise<HardenedDeviceActivationResult> {
  const deviceId = input.deviceId.trim();
  if (!deviceId) {
    throw new SecurityDomainError('Invalid Request', 'INVALID_DEVICE_ID', 'Field "deviceId" is required.', 400);
  }

  const policy = resolvePolicy(ctx.config, {
    ...input.policy,
    ...(input.ttlSec !== undefined ? { codeTtlSec: input.ttlSec, qrTtlSec: input.ttlSec } : {}),
  });

  const challengeId = generateActivationSecret(16);
  await enforceActivationRateLimits(ctx, {
    deviceId,
    clientIp: input.clientIp,
    challengeId,
    correlationId,
    policyOverride: policy,
  });

  if (policy.requireFingerprint && !input.deviceFingerprint) {
    throw new SecurityDomainError('Invalid Request', 'DEVICE_FINGERPRINT_REQUIRED', 'Device fingerprint is required by policy.', 400);
  }

  const fingerprintBinding = input.deviceFingerprint
    ? normalizeAndHashFingerprint(input.deviceFingerprint)
    : undefined;
  const now = ctx.nowEpochSec();
  const expiresAtEpochSec = now + policy.codeTtlSec;
  const qrExpiresAtEpochSec = now + policy.qrTtlSec;
  const deviceCode = generateActivationSecret(24);

  const userCode = generateUserCode();
  const clientClass = input.clientClass?.trim() || 'smart-tv';
  const verificationUriComplete = `${ctx.config.verificationUri}?user_code=${encodeURIComponent(userCode)}`;

  const qrPayload: QrActivationPayload = {
    schemaVersion: DEVICE_ACTIVATION_SCHEMA_VERSION,
    challengeId,
    deviceId,
    userCode,
    nonce: generateActivationSecret(16),
    ...(fingerprintBinding ? { fingerprintHash: fingerprintBinding.fingerprintHash } : {}),
    issuedAtEpochSec: now,
    expiresAtEpochSec: qrExpiresAtEpochSec,
    verificationUri: verificationUriComplete,
  };
  const qrToken = await signQrActivationPayload(qrPayload, ctx.crypto);

  await ctx.store.putItem({
    pk: `${PARTITION_PREFIXES.DEVICE}${deviceCode}`,
    sk: 'META',
    ttl: expiresAtEpochSec,
    challengeId,
    deviceCode,
    userCode,
    verificationUri: ctx.config.verificationUri,
    verificationUriComplete,
    deviceId,
    clientClass,
    ...(fingerprintBinding ? { fingerprintHash: fingerprintBinding.fingerprintHash } : {}),
    status: 'PENDING',
    expiresAtEpochSec,
    intervalSec: 5,
  });
  await ctx.store.putItem({
    pk: `${PARTITION_PREFIXES.USER_CODE}${userCode}`,
    sk: 'LINK',
    ttl: expiresAtEpochSec,
    deviceCode,
    challengeId,
  });
  await ctx.store.putItem({
    pk: `${PARTITION_PREFIXES.DEVICE}CHALLENGE#${challengeId}`,
    sk: 'LINK',
    ttl: expiresAtEpochSec,
    deviceCode,
    userCode,
    deviceId,
  });

  await recordActivationAudit(ctx, {
    challengeId,
    deviceId,
    action: 'CHALLENGE_STARTED',
    severity: 'INFO',
    correlationId,
    auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_STARTED,
    clientIp: input.clientIp,
    fingerprintHash: fingerprintBinding?.fingerprintHash,
  });
  await recordActivationAudit(ctx, {
    challengeId,
    deviceId,
    action: 'QR_GENERATED',
    severity: 'INFO',
    correlationId,
    auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_QR_GENERATED,
    clientIp: input.clientIp,
    fingerprintHash: fingerprintBinding?.fingerprintHash,
  });

  return {
    schemaVersion: DEVICE_ACTIVATION_SCHEMA_VERSION,
    challengeId,
    deviceCode,
    userCode,
    verificationUri: ctx.config.verificationUri,
    verificationUriComplete,
    qrToken,
    deviceId,
    clientClass,
    ...(fingerprintBinding ? { fingerprintHash: fingerprintBinding.fingerprintHash } : {}),
    status: 'PENDING',
    expiresAtEpochSec,
    intervalSec: 5,
  };
}

/** Verifies an ES256 signed QR activation token, enforces single-use nonce replay protection, and checks fingerprint binding. */
export async function verifyQrActivation(
  ctx: HardeningContext,
  input: VerifyQrActivationInput,
  correlationId: string,
): Promise<QrVerificationResult> {
  const payloadDeviceId = input.qrToken?.payload?.deviceId ?? 'unknown';
  const payloadChallengeId = input.qrToken?.payload?.challengeId ?? 'unknown';

  await enforceActivationRateLimits(ctx, {
    deviceId: payloadDeviceId,
    clientIp: input.clientIp,
    challengeId: payloadChallengeId,
    correlationId,
    policyOverride: input.policy,
  });

  const verification = await verifyQrActivationPayload(input.qrToken, ctx.crypto, ctx.nowEpochSec());
  if (!verification.valid || !verification.payload) {
    throw new SecurityDomainError('Unauthorized', 'INVALID_QR_PAYLOAD', `QR activation payload rejected: ${verification.reason ?? 'INVALID'}.`, 401);
  }

  const { payload } = verification;
  const challengeLink = await ctx.store.getItem(`${PARTITION_PREFIXES.DEVICE}CHALLENGE#${payload.challengeId}`, 'LINK', true);
  if (challengeLink && typeof challengeLink['deviceCode'] === 'string') {
    const existing = parseStoredDeviceRecord(await ctx.store.getItem(`${PARTITION_PREFIXES.DEVICE}${challengeLink['deviceCode']}`, 'META', true));
    if (existing?.status === 'REVOKED') {
      throw new SecurityDomainError('Forbidden', 'DEVICE_ACTIVATION_REVOKED', 'Device activation challenge has been revoked.', 403);
    }
  }

  try {
    await consumeQrNonceOnce(ctx.store, payload.nonce, payload.challengeId, payload.expiresAtEpochSec, ctx.nowEpochSec());
  } catch (err: unknown) {
    if (err instanceof SecurityDomainError && err.errorCode === 'QR_PAYLOAD_REPLAYED') {
      await recordActivationAudit(ctx, {
        challengeId: payload.challengeId,
        deviceId: payload.deviceId,
        action: 'REPLAY_REJECTED',
        severity: 'HIGH',
        correlationId,
        auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_REPLAY_REJECTED,
        clientIp: input.clientIp,
        reason: 'QR_NONCE_REPLAYED',
      });
    }
    throw err;
  }

  if (payload.fingerprintHash) {
    if (!input.deviceFingerprint) {
      await recordActivationAudit(ctx, {
        challengeId: payload.challengeId,
        deviceId: payload.deviceId,
        action: 'FINGERPRINT_MISMATCH',
        severity: 'HIGH',
        correlationId,
        auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_FINGERPRINT_MISMATCH,
        clientIp: input.clientIp,
        reason: 'MISSING_FINGERPRINT',
      });
      throw new SecurityDomainError('Forbidden', 'DEVICE_FINGERPRINT_MISMATCH', 'Device fingerprint is required for this bound QR challenge.', 403);
    }
    const presented = normalizeAndHashFingerprint(input.deviceFingerprint);
    if (!constantTimeEqual(payload.fingerprintHash, presented.fingerprintHash)) {
      await recordActivationAudit(ctx, {
        challengeId: payload.challengeId,
        deviceId: payload.deviceId,
        action: 'FINGERPRINT_MISMATCH',
        severity: 'HIGH',
        correlationId,
        auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_FINGERPRINT_MISMATCH,
        clientIp: input.clientIp,
        fingerprintHash: presented.fingerprintHash,
        reason: 'FINGERPRINT_HASH_MISMATCH',
      });
      throw new SecurityDomainError('Forbidden', 'DEVICE_FINGERPRINT_MISMATCH', 'Device fingerprint does not match the activation challenge.', 403);
    }
  }

  await recordActivationAudit(ctx, {
    challengeId: payload.challengeId,
    deviceId: payload.deviceId,
    action: 'QR_VERIFIED',
    severity: 'INFO',
    correlationId,
    auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_QR_VERIFIED,
    clientIp: input.clientIp,
    fingerprintHash: payload.fingerprintHash,
  });

  return {
    schemaVersion: DEVICE_ACTIVATION_SCHEMA_VERSION,
    valid: true,
    challengeId: payload.challengeId,
    deviceId: payload.deviceId,
    userCode: payload.userCode,
    verifiedAtEpochSec: ctx.nowEpochSec(),
  };
}

/** Explicitly revokes a pending or approved device activation challenge and removes its user-code lookup link. */
export async function revokeActivation(
  ctx: HardeningContext,
  input: RevokeDeviceActivationInput,
  correlationId: string,
): Promise<RevokeDeviceActivationResult> {
  let deviceCode = input.deviceCode?.trim();
  if (!deviceCode && input.challengeId?.trim()) {
    const link = await ctx.store.getItem(`${PARTITION_PREFIXES.DEVICE}CHALLENGE#${input.challengeId.trim()}`, 'LINK', true);
    if (link && typeof link['deviceCode'] === 'string') deviceCode = link['deviceCode'];
  }
  if (!deviceCode && input.userCode?.trim()) {
    const link = parseDeviceCodeLink(await ctx.store.getItem(`${PARTITION_PREFIXES.USER_CODE}${input.userCode.trim().toUpperCase()}`, 'LINK', true));
    if (link) deviceCode = link.deviceCode;
  }

  if (!deviceCode) {
    throw new SecurityDomainError('Not Found', 'DEVICE_CODE_NOT_FOUND', 'Device activation challenge not found.', 404);
  }

  const existing = parseStoredDeviceRecord(await ctx.store.getItem(`${PARTITION_PREFIXES.DEVICE}${deviceCode}`, 'META', true));
  if (!existing) {
    throw new SecurityDomainError('Not Found', 'DEVICE_CODE_NOT_FOUND', 'Device activation challenge expired or not found.', 404);
  }

  const reason = input.reason?.trim() || 'EXPLICIT_REVOCATION';
  await ctx.store.putItem({ ...existing, status: 'REVOKED' });
  await ctx.store.deleteItem(`${PARTITION_PREFIXES.USER_CODE}${existing.userCode}`, 'LINK');

  const challengeId = existing.challengeId ?? deviceCode;
  await recordActivationAudit(ctx, {
    challengeId,
    deviceId: existing.deviceId,
    action: 'CHALLENGE_REVOKED',
    severity: 'WARN',
    correlationId,
    auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_REVOKED,
    clientIp: input.clientIp,
    reason,
  });

  return {
    schemaVersion: DEVICE_ACTIVATION_SCHEMA_VERSION,
    challengeId,
    deviceId: existing.deviceId,
    status: 'REVOKED',
    revokedAtEpochSec: ctx.nowEpochSec(),
    reason,
  };
}
