import { DEVICE_ACTIVATION_STATUSES, PARTITION_PREFIXES, SECURITY_AUDIT_EVENTS, SECURITY_AUDIT_SEVERITIES } from '#src/constants/security';
import {
  ACTIVATION_AUDIT_ACTIONS,
  constantTimeEqual,
  consumeQrNonceOnce,
  DEVICE_ACTIVATION_SCHEMA_VERSION,
  normalizeAndHashFingerprint,
  verifyQrActivationPayload,
  type QrVerificationResult,
  type RevokeDeviceActivationInput,
  type RevokeDeviceActivationResult,
  type VerifyQrActivationInput,
} from '#src/deviceActivation/index';
import { SecurityDomainError } from '#src/errors/index';
import { enforceActivationRateLimits, recordActivationAudit, type HardeningContext } from './activationPolicyAndAudit.ts';
import { parseDeviceCodeLink, parseStoredDeviceRecord } from './deviceRecordParsers.ts';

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
    if (existing?.status === DEVICE_ACTIVATION_STATUSES.REVOKED) {
      throw new SecurityDomainError('Forbidden', 'DEVICE_ACTIVATION_REVOKED', 'Device activation challenge has been revoked.', 403);
    }
  }

  try {
    await consumeQrNonceOnce(ctx.store, payload.nonce, payload.challengeId, payload.expiresAtEpochSec, ctx.nowEpochSec());
  } catch (err: unknown) {
    if (err instanceof SecurityDomainError && err.errorCode === 'QR_PAYLOAD_REPLAYED') {
      await recordActivationAudit(ctx, {
        challengeId: payload.challengeId, deviceId: payload.deviceId, action: ACTIVATION_AUDIT_ACTIONS.REPLAY_REJECTED,
        severity: SECURITY_AUDIT_SEVERITIES.HIGH, correlationId, auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_REPLAY_REJECTED,
        clientIp: input.clientIp, reason: 'QR_NONCE_REPLAYED',
      });
    }
    throw err;
  }

  if (payload.fingerprintHash) {
    const presented = input.deviceFingerprint ? normalizeAndHashFingerprint(input.deviceFingerprint) : null;
    if (!presented || !constantTimeEqual(payload.fingerprintHash, presented.fingerprintHash)) {
      await recordActivationAudit(ctx, {
        challengeId: payload.challengeId, deviceId: payload.deviceId, action: ACTIVATION_AUDIT_ACTIONS.FINGERPRINT_MISMATCH,
        severity: SECURITY_AUDIT_SEVERITIES.HIGH, correlationId, auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_FINGERPRINT_MISMATCH,
        clientIp: input.clientIp, fingerprintHash: presented?.fingerprintHash,
        reason: presented ? 'FINGERPRINT_HASH_MISMATCH' : 'MISSING_FINGERPRINT',
      });
      throw new SecurityDomainError('Forbidden', 'DEVICE_FINGERPRINT_MISMATCH', 'Device fingerprint does not match the activation challenge.', 403);
    }
  }

  await recordActivationAudit(ctx, {
    challengeId: payload.challengeId, deviceId: payload.deviceId, action: ACTIVATION_AUDIT_ACTIONS.QR_VERIFIED,
    severity: SECURITY_AUDIT_SEVERITIES.INFO, correlationId, auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_QR_VERIFIED,
    clientIp: input.clientIp, fingerprintHash: payload.fingerprintHash,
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

  if (!deviceCode) throw new SecurityDomainError('Not Found', 'DEVICE_CODE_NOT_FOUND', 'Device activation challenge not found.', 404);

  const existing = parseStoredDeviceRecord(await ctx.store.getItem(`${PARTITION_PREFIXES.DEVICE}${deviceCode}`, 'META', true));
  if (!existing) throw new SecurityDomainError('Not Found', 'DEVICE_CODE_NOT_FOUND', 'Device activation challenge expired or not found.', 404);

  const reason = input.reason?.trim() || 'EXPLICIT_REVOCATION';
  await ctx.store.putItem({ ...existing, status: DEVICE_ACTIVATION_STATUSES.REVOKED });
  await ctx.store.deleteItem(`${PARTITION_PREFIXES.USER_CODE}${existing.userCode}`, 'LINK');

  const challengeId = existing.challengeId ?? deviceCode;
  await recordActivationAudit(ctx, {
    challengeId, deviceId: existing.deviceId, action: ACTIVATION_AUDIT_ACTIONS.CHALLENGE_REVOKED, severity: SECURITY_AUDIT_SEVERITIES.WARN,
    correlationId, auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_REVOKED, clientIp: input.clientIp, reason,
  });

  return {
    schemaVersion: DEVICE_ACTIVATION_SCHEMA_VERSION,
    challengeId,
    deviceId: existing.deviceId,
    status: DEVICE_ACTIVATION_STATUSES.REVOKED,
    revokedAtEpochSec: ctx.nowEpochSec(),
    reason,
  };
}
