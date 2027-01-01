import { DEVICE_ACTIVATION_STATUSES, PARTITION_PREFIXES, SECURITY_AUDIT_EVENTS, SECURITY_AUDIT_SEVERITIES } from '#src/constants/security';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { generateOpaqueToken, sha256Hex, signJwt } from '#src/crypto/tokenUtils';
import {
  ACTIVATION_AUDIT_ACTIONS,
  constantTimeEqual,
  normalizeAndHashFingerprint,
} from '#src/deviceActivation/index';
import { SecurityDomainError } from '#src/errors/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { IssuedTokenPair, UserEntitlements } from '#src/types/domain';
import { enforceActivationRateLimits, recordActivationAudit, type HardeningContext } from './activationPolicyAndAudit.ts';
import { parseStoredDeviceRecord } from './deviceRecordParsers.ts';

/** Mints a signed ES256 access JWT and rotating refresh token generation in DynamoDB. */
export async function issueTokenGeneration(
  config: SecurityPlaneConfig,
  store: DynamoDocumentStore,
  crypto: KmsCryptoProvider,
  nowEpochSec: () => number,
  params: { familyId: string; userId: string; deviceId: string; entitlements: UserEntitlements; generation: number; previousTokenHashes: string[] },
): Promise<IssuedTokenPair> {
  const now = nowEpochSec();
  const refreshToken = generateOpaqueToken(32);
  const accessToken = await signJwt(
    { iss: config.issuer, aud: config.audience, sub: params.userId, deviceId: params.deviceId, familyId: params.familyId, entitlements: params.entitlements, iat: now, exp: now + config.accessTokenTtlSec },
    crypto,
  );

  await store.putItem({
    pk: `${PARTITION_PREFIXES.TOKEN_FAMILY}${params.familyId}`,
    sk: 'FAMILY',
    ttl: now + config.refreshTokenTtlSec,
    familyId: params.familyId,
    userId: params.userId,
    deviceId: params.deviceId,
    entitlements: params.entitlements,
    generation: params.generation,
    activeTokenHash: sha256Hex(refreshToken),
    previousTokenHashes: params.previousTokenHashes,
    revoked: false,
  });

  return { accessToken, refreshToken, tokenType: 'Bearer', expiresInSec: config.accessTokenTtlSec, familyId: params.familyId, generation: params.generation };
}

/** Validated device code exchange outcome. */
export interface ValidatedDeviceCodeGrant {
  readonly userId: string;
  readonly deviceId: string;
  readonly entitlements: UserEntitlements;
  readonly challengeId?: string | undefined;
  readonly fingerprintHash?: string | undefined;
}

/** Validates, rate-limits, checks fingerprint binding, and atomically consumes a device code. */
export async function validateAndConsumeDeviceCode(
  ctx: HardeningContext,
  deviceCode: string,
  correlationId: string,
  options?: { deviceFingerprint?: string | Readonly<Record<string, unknown>> | undefined; clientIp?: string | undefined },
): Promise<ValidatedDeviceCodeGrant> {
  const pk = `${PARTITION_PREFIXES.DEVICE}${deviceCode}`;
  const record = parseStoredDeviceRecord(await ctx.store.getItem(pk, 'META', true));
  if (!record || !constantTimeEqual(record.deviceCode, deviceCode)) {
    throw new SecurityDomainError('Invalid Grant', 'EXPIRED_TOKEN', 'Device code expired or unknown.', 400);
  }

  if (options?.clientIp) {
    await enforceActivationRateLimits(ctx, {
      deviceId: record.deviceId,
      clientIp: options.clientIp,
      challengeId: record.challengeId,
      correlationId,
    });
  }

  if (record.status === DEVICE_ACTIVATION_STATUSES.REVOKED) {
    throw new SecurityDomainError('Forbidden', 'DEVICE_ACTIVATION_REVOKED', 'Device activation challenge has been revoked.', 403);
  }

  if (record.status === DEVICE_ACTIVATION_STATUSES.PENDING) {
    throw new SecurityDomainError('Authorization Pending', 'AUTHORIZATION_PENDING', 'User has not yet approved the device.', 428);
  }

  if (record.status === DEVICE_ACTIVATION_STATUSES.DENIED || !record.userId || !record.entitlements) {
    await ctx.store.deleteItem(pk, 'META');
    throw new SecurityDomainError('Access Denied', 'ACCESS_DENIED', 'Device authorization was denied.', 403);
  }

  if (record.fingerprintHash) {
    const presented = options?.deviceFingerprint ? normalizeAndHashFingerprint(options.deviceFingerprint) : null;
    if (!presented || !constantTimeEqual(record.fingerprintHash, presented.fingerprintHash)) {
      await recordActivationAudit(ctx, {
        challengeId: record.challengeId ?? deviceCode,
        deviceId: record.deviceId,
        action: ACTIVATION_AUDIT_ACTIONS.FINGERPRINT_MISMATCH,
        severity: SECURITY_AUDIT_SEVERITIES.HIGH,
        correlationId,
        auditEventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_FINGERPRINT_MISMATCH,
        clientIp: options?.clientIp,
        fingerprintHash: presented?.fingerprintHash,
        reason: presented ? 'FINGERPRINT_HASH_MISMATCH' : 'MISSING_FINGERPRINT',
      });
      throw new SecurityDomainError('Forbidden', 'DEVICE_FINGERPRINT_MISMATCH', 'Device fingerprint does not match the activation challenge.', 403);
    }
  }

  await ctx.store.deleteItem(pk, 'META');
  await ctx.store.deleteItem(`${PARTITION_PREFIXES.USER_CODE}${record.userCode}`, 'LINK');

  return {
    userId: record.userId,
    deviceId: record.deviceId,
    entitlements: record.entitlements,
    challengeId: record.challengeId,
    fingerprintHash: record.fingerprintHash,
  };
}
