import { createFailedResponse, createSuccessfulResponse } from '#src/constants/envelopes';
import { HTTP_STATUS } from '#src/constants/httpStatus';
import type { SignedQrActivationToken } from '#src/deviceActivation/index';
import type { RequestWithDependencies } from '#src/middleware/types';
import type { HttpResponse } from '#src/types/event';

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function extractClientIp(event: RequestWithDependencies): string | undefined {
  const forwarded = event.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0]?.trim();
  }
  const bodyIp = event.body?.['clientIp'];
  return typeof bodyIp === 'string' && bodyIp.trim() ? bodyIp.trim() : undefined;
}

function extractFingerprint(raw: unknown): string | Readonly<Record<string, unknown>> | undefined {
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  if (isPlainRecord(raw)) return raw;
  return undefined;
}

function parseSignedQrToken(raw: unknown): SignedQrActivationToken | null {
  if (!isPlainRecord(raw)) return null;

  const p = raw['payload'];
  if (!isPlainRecord(p)) return null;

  if (
    raw['schemaVersion'] !== '1.0.0'
    || typeof raw['canonicalPayload'] !== 'string'
    || typeof raw['signature'] !== 'string'
    || typeof raw['kid'] !== 'string'
    || raw['alg'] !== 'ES256'
    || p['schemaVersion'] !== '1.0.0'
    || typeof p['challengeId'] !== 'string'
    || typeof p['deviceId'] !== 'string'
    || typeof p['userCode'] !== 'string'
    || typeof p['nonce'] !== 'string'
    || typeof p['issuedAtEpochSec'] !== 'number'
    || typeof p['expiresAtEpochSec'] !== 'number'
    || typeof p['verificationUri'] !== 'string'
  ) {
    return null;
  }

  const fingerprintHash = typeof p['fingerprintHash'] === 'string' ? p['fingerprintHash'] : undefined;

  return {
    schemaVersion: '1.0.0',
    canonicalPayload: raw['canonicalPayload'],
    signature: raw['signature'],
    kid: raw['kid'],
    alg: 'ES256',
    payload: {
      schemaVersion: '1.0.0',
      challengeId: p['challengeId'],
      deviceId: p['deviceId'],
      userCode: p['userCode'],
      nonce: p['nonce'],
      issuedAtEpochSec: p['issuedAtEpochSec'],
      expiresAtEpochSec: p['expiresAtEpochSec'],
      verificationUri: p['verificationUri'],
      ...(fingerprintHash !== undefined ? { fingerprintHash } : {}),
    },
  };
}

/** Initiates a hardened RFC 8628 device activation challenge with QR signing, rate limits, and fingerprint binding. */
export async function startHardenedDeviceAuthController(event: RequestWithDependencies): Promise<HttpResponse> {
  const rawDeviceId = event.body?.['deviceId'];
  const deviceId = typeof rawDeviceId === 'string' ? rawDeviceId.trim() : '';
  if (!deviceId) {
    return createFailedResponse('Invalid Request', 'Field "deviceId" is required.', HTTP_STATUS.BAD_REQUEST);
  }

  const rawClientClass = event.body?.['clientClass'];
  const rawTtl = event.body?.['ttlSec'];
  const result = await event.dependencies.deviceAuthService.startHardenedDeviceAuthorization(
    {
      deviceId,
      clientClass: typeof rawClientClass === 'string' ? rawClientClass.trim() : undefined,
      clientIp: extractClientIp(event),
      deviceFingerprint: extractFingerprint(event.body?.['deviceFingerprint']),
      ttlSec: typeof rawTtl === 'number' ? rawTtl : undefined,
    },
    event.correlationId,
  );

  return createSuccessfulResponse('Hardened device activation challenge created', result, HTTP_STATUS.CREATED);
}

/** Verifies and atomically consumes an ES256 signed QR activation payload (`POST /v1/device-auth/qr/verify`). */
export async function verifyQrActivationController(event: RequestWithDependencies): Promise<HttpResponse> {
  const qrToken = parseSignedQrToken(event.body?.['qrToken']);
  if (!qrToken) {
    return createFailedResponse('Invalid Request', 'Valid "qrToken" object is required.', HTTP_STATUS.BAD_REQUEST);
  }

  const result = await event.dependencies.deviceAuthService.verifyQrActivationToken(
    {
      qrToken,
      clientIp: extractClientIp(event),
      deviceFingerprint: extractFingerprint(event.body?.['deviceFingerprint']),
    },
    event.correlationId,
  );

  return createSuccessfulResponse('QR activation payload verified', result, HTTP_STATUS.OK);
}

/** Explicitly revokes a pending or approved device activation challenge (`POST /v1/device-auth/revoke`). */
export async function revokeDeviceActivationController(event: RequestWithDependencies): Promise<HttpResponse> {
  const challengeId = typeof event.body?.['challengeId'] === 'string' ? event.body['challengeId'].trim() : undefined;
  const deviceCode = typeof event.body?.['deviceCode'] === 'string' ? event.body['deviceCode'].trim() : undefined;
  const userCode = typeof event.body?.['userCode'] === 'string' ? event.body['userCode'].trim() : undefined;
  const reason = typeof event.body?.['reason'] === 'string' ? event.body['reason'].trim() : undefined;

  if (!challengeId && !deviceCode && !userCode) {
    return createFailedResponse('Invalid Request', 'One of "challengeId", "deviceCode", or "userCode" is required.', HTTP_STATUS.BAD_REQUEST);
  }

  const result = await event.dependencies.deviceAuthService.revokeDeviceAuthorization(
    {
      challengeId,
      deviceCode,
      userCode,
      reason,
      clientIp: extractClientIp(event),
    },
    event.correlationId,
  );

  return createSuccessfulResponse('Device activation challenge revoked', result, HTTP_STATUS.OK);
}

/** Returns sanitized activation audit trail entries for a challenge (`GET /v1/device-auth/audit/{challengeId}`). */
export async function getActivationAuditController(event: RequestWithDependencies): Promise<HttpResponse> {
  const challengeId = event.pathParams['challengeId']?.trim() ?? '';
  if (!challengeId) {
    return createFailedResponse('Invalid Request', 'Path parameter "challengeId" is required.', HTTP_STATUS.BAD_REQUEST);
  }

  const entries = await event.dependencies.deviceAuthService.getActivationAuditTrail(challengeId);

  return createSuccessfulResponse('Activation audit trail', { challengeId, entries }, HTTP_STATUS.OK);
}
