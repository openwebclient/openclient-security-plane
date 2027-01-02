import { createFailedResponse, createSuccessfulResponse } from '#src/constants/envelopes';
import { HTTP_STATUS } from '#src/constants/httpStatus';
import { isMaturityRating, MATURITY_RATINGS } from '#src/constants/security';
import type { RequestWithDependencies } from '#src/middleware/types';
import type { UserEntitlements } from '#src/types/domain';
import type { HttpResponse } from '#src/types/event';

function parseMaturity(val: unknown): UserEntitlements['maxMaturityRating'] {
  return isMaturityRating(val) ? val : MATURITY_RATINGS.TV_MA;
}

function parseEntitlements(raw: unknown): UserEntitlements {
  const obj = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : {};
  const rec: Record<string, unknown> = { ...obj };
  const maxConcurrent = rec['maxConcurrentStreams'];
  const country = rec['countryCode'];

  return {
    isPremium: Boolean(rec['isPremium']),
    maxConcurrentStreams: typeof maxConcurrent === 'number' && maxConcurrent > 0 ? maxConcurrent : 1,
    maxMaturityRating: parseMaturity(rec['maxMaturityRating']),
    countryCode: typeof country === 'string' && country.trim() ? country.trim().toUpperCase() : 'US',
  };
}

/** Serves the public ES256 JSON Web Key Set for stateless edge verification (`GET /.well-known/jwks.json`). */
export async function getJwksController(event: RequestWithDependencies): Promise<HttpResponse> {
  const keys = event.dependencies.crypto.getPublicJwks
    ? await event.dependencies.crypto.getPublicJwks()
    : [await event.dependencies.crypto.getPublicJwk()];

  return createSuccessfulResponse('JWKS public signing keys', { keys }, HTTP_STATUS.OK, {
    'cache-control': 'public, max-age=300',
  });
}

/** Initiates an RFC 8628 device authorization challenge (`POST /v1/device-auth/start`). */
export async function startDeviceAuthController(event: RequestWithDependencies): Promise<HttpResponse> {
  const rawDeviceId = event.body?.['deviceId'];
  const rawClientClass = event.body?.['clientClass'];
  const deviceId = typeof rawDeviceId === 'string' ? rawDeviceId.trim() : '';
  const clientClass = typeof rawClientClass === 'string' ? rawClientClass.trim() : 'smart-tv';

  if (!deviceId) {
    return createFailedResponse('Invalid Request', 'Field "deviceId" is required.', HTTP_STATUS.BAD_REQUEST);
  }

  const result = await event.dependencies.deviceAuthService.startDeviceAuthorization(
    deviceId,
    clientClass,
    event.correlationId,
  );

  return createSuccessfulResponse('Device activation code created', result, HTTP_STATUS.CREATED);
}

/** Approves or denies a pending device activation challenge (`POST /v1/device-auth/approve`). */
export async function approveDeviceAuthController(event: RequestWithDependencies): Promise<HttpResponse> {
  const rawUserCode = event.body?.['userCode'];
  const rawUserId = event.body?.['userId'];
  const userCode = typeof rawUserCode === 'string' ? rawUserCode.trim() : '';
  const userId = typeof rawUserId === 'string' ? rawUserId.trim() : '';
  const approve = event.body?.['approve'] !== false;

  if (!userCode || !userId) {
    return createFailedResponse('Invalid Request', 'Fields "userCode" and "userId" are required.', HTTP_STATUS.BAD_REQUEST);
  }

  const entitlements = parseEntitlements(event.body?.['entitlements']);

  const result = await event.dependencies.deviceAuthService.approveDeviceAuthorization(
    userCode,
    userId,
    entitlements,
    approve,
    event.correlationId,
  );

  return createSuccessfulResponse('Device activation updated', result, HTTP_STATUS.OK);
}

/** Exchanges an approved device code for an OAuth 2.1 token pair (`POST /v1/device-auth/token`). */
export async function exchangeDeviceTokenController(event: RequestWithDependencies): Promise<HttpResponse> {
  const rawDeviceCode = event.body?.['deviceCode'];
  const deviceCode = typeof rawDeviceCode === 'string' ? rawDeviceCode.trim() : '';
  if (!deviceCode) {
    return createFailedResponse('Invalid Request', 'Field "deviceCode" is required.', HTTP_STATUS.BAD_REQUEST);
  }

  const rawFingerprint = event.body?.['deviceFingerprint'];
  const deviceFingerprint =
    typeof rawFingerprint === 'string'
      ? rawFingerprint.trim()
      : typeof rawFingerprint === 'object' && rawFingerprint !== null && !Array.isArray(rawFingerprint)
        ? (rawFingerprint as Readonly<Record<string, unknown>>)
        : undefined;

  const forwarded = event.headers['x-forwarded-for'];
  const bodyIp = event.body?.['clientIp'];
  const clientIp =
    typeof forwarded === 'string' && forwarded.trim()
      ? forwarded.split(',')[0]?.trim()
      : typeof bodyIp === 'string' && bodyIp.trim()
        ? bodyIp.trim()
        : undefined;

  const tokens = await event.dependencies.deviceAuthService.exchangeDeviceCode(
    deviceCode,
    event.correlationId,
    { deviceFingerprint, clientIp },
  );

  return createSuccessfulResponse('Device tokens issued', tokens, HTTP_STATUS.OK);
}

/** Rotates a refresh token within its family with replay detection (`POST /v1/tokens/refresh`). */
export async function rotateRefreshTokenController(event: RequestWithDependencies): Promise<HttpResponse> {
  const rawFamilyId = event.body?.['familyId'];
  const rawRefreshToken = event.body?.['refreshToken'];
  const familyId = typeof rawFamilyId === 'string' ? rawFamilyId.trim() : '';
  const refreshToken = typeof rawRefreshToken === 'string' ? rawRefreshToken.trim() : '';

  if (!familyId || !refreshToken) {
    return createFailedResponse('Invalid Request', 'Fields "familyId" and "refreshToken" are required.', HTTP_STATUS.BAD_REQUEST);
  }

  const tokens = await event.dependencies.deviceAuthService.rotateRefreshToken(
    familyId,
    refreshToken,
    event.correlationId,
  );

  return createSuccessfulResponse('Token pair rotated', tokens, HTTP_STATUS.OK);
}
