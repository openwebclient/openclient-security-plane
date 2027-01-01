import { DEVICE_ACTIVATION_STATUSES, PARTITION_PREFIXES, SECURITY_AUDIT_EVENTS, SECURITY_AUDIT_SEVERITIES } from '#src/constants/security';
import { generateUserCode } from '#src/crypto/tokenUtils';
import {
  ACTIVATION_AUDIT_ACTIONS,
  DEVICE_ACTIVATION_SCHEMA_VERSION,
  generateActivationSecret,
  normalizeAndHashFingerprint,
  signQrActivationPayload,
  type HardenedDeviceActivationResult,
  type QrActivationPayload,
  type StartHardenedActivationInput,
} from '#src/deviceActivation/index';
import { SecurityDomainError } from '#src/errors/index';
import {
  enforceActivationRateLimits,
  recordActivationAudit,
  resolveActivationPolicy,
  type HardeningContext,
} from './activationPolicyAndAudit.ts';

export { enforceActivationRateLimits, recordActivationAudit, type HardeningContext } from './activationPolicyAndAudit.ts';
export { revokeActivation, verifyQrActivation } from './activationQrAndRevoke.ts';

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

  const policy = resolveActivationPolicy(ctx.config, {
    ...input.policy,
    ...(input.ttlSec !== undefined ? { codeTtlSec: input.ttlSec, qrTtlSec: input.ttlSec } : {}),
  });

  const challengeId = generateActivationSecret(16);
  await enforceActivationRateLimits(ctx, {
    deviceId, clientIp: input.clientIp, challengeId, correlationId, policyOverride: policy,
  });

  if (policy.requireFingerprint && !input.deviceFingerprint) {
    throw new SecurityDomainError('Invalid Request', 'DEVICE_FINGERPRINT_REQUIRED', 'Device fingerprint is required by policy.', 400);
  }

  const fingerprintBinding = input.deviceFingerprint ? normalizeAndHashFingerprint(input.deviceFingerprint) : undefined;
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
    pk: `${PARTITION_PREFIXES.DEVICE}${deviceCode}`, sk: 'META', ttl: expiresAtEpochSec,
    challengeId, deviceCode, userCode, verificationUri: ctx.config.verificationUri, verificationUriComplete,
    deviceId, clientClass, ...(fingerprintBinding ? { fingerprintHash: fingerprintBinding.fingerprintHash } : {}),
    status: DEVICE_ACTIVATION_STATUSES.PENDING, expiresAtEpochSec, intervalSec: 5,
  });
  await ctx.store.putItem({
    pk: `${PARTITION_PREFIXES.USER_CODE}${userCode}`, sk: 'LINK', ttl: expiresAtEpochSec, deviceCode, challengeId,
  });
  await ctx.store.putItem({
    pk: `${PARTITION_PREFIXES.DEVICE}CHALLENGE#${challengeId}`, sk: 'LINK', ttl: expiresAtEpochSec, deviceCode, userCode, deviceId,
  });

  await recordActivationAudit(ctx, {
    challengeId, deviceId, action: ACTIVATION_AUDIT_ACTIONS.CHALLENGE_STARTED, severity: SECURITY_AUDIT_SEVERITIES.INFO,
    correlationId, auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_STARTED,
    clientIp: input.clientIp, fingerprintHash: fingerprintBinding?.fingerprintHash,
  });
  await recordActivationAudit(ctx, {
    challengeId, deviceId, action: ACTIVATION_AUDIT_ACTIONS.QR_GENERATED, severity: SECURITY_AUDIT_SEVERITIES.INFO,
    correlationId, auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_QR_GENERATED,
    clientIp: input.clientIp, fingerprintHash: fingerprintBinding?.fingerprintHash,
  });

  return {
    schemaVersion: DEVICE_ACTIVATION_SCHEMA_VERSION,
    challengeId, deviceCode, userCode,
    verificationUri: ctx.config.verificationUri, verificationUriComplete, qrToken,
    deviceId, clientClass, ...(fingerprintBinding ? { fingerprintHash: fingerprintBinding.fingerprintHash } : {}),
    status: DEVICE_ACTIVATION_STATUSES.PENDING, expiresAtEpochSec, intervalSec: 5,
  };
}
