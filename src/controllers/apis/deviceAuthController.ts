import { createFailedResponse, createSuccessfulResponse } from '../../constants/envelopes.ts';
import type { RequestWithDependencies } from '../../middleware/pipeline.ts';
import type { UserEntitlements } from '../../types/domain.ts';
import type { HttpResponse } from '../../types/event.ts';

export async function getJwksController(event: RequestWithDependencies): Promise<HttpResponse> {
  const keys = event.dependencies.crypto.getPublicJwks
    ? await event.dependencies.crypto.getPublicJwks()
    : [await event.dependencies.crypto.getPublicJwk()];

  return createSuccessfulResponse('JWKS public signing keys', { keys }, 200, {
    'cache-control': 'public, max-age=300',
  });
}

export async function startDeviceAuthController(event: RequestWithDependencies): Promise<HttpResponse> {
  const deviceId = typeof event.body?.deviceId === 'string' ? event.body.deviceId.trim() : '';
  const clientClass = typeof event.body?.clientClass === 'string' ? event.body.clientClass.trim() : 'smart-tv';

  if (!deviceId) {
    return createFailedResponse('Invalid Request', 'Field "deviceId" is required.', 400);
  }

  const result = await event.dependencies.deviceAuthService.startDeviceAuthorization(
    deviceId,
    clientClass,
    event.correlationId,
  );

  return createSuccessfulResponse('Device activation code created', result, 201);
}

export async function approveDeviceAuthController(event: RequestWithDependencies): Promise<HttpResponse> {
  const userCode = typeof event.body?.userCode === 'string' ? event.body.userCode.trim() : '';
  const userId = typeof event.body?.userId === 'string' ? event.body.userId.trim() : '';
  const approve = event.body?.approve !== false;

  if (!userCode || !userId) {
    return createFailedResponse('Invalid Request', 'Fields "userCode" and "userId" are required.', 400);
  }

  const rawEnt = (event.body?.entitlements ?? {}) as Partial<UserEntitlements>;
  const entitlements: UserEntitlements = {
    isPremium: Boolean(rawEnt.isPremium),
    maxConcurrentStreams: typeof rawEnt.maxConcurrentStreams === 'number' && rawEnt.maxConcurrentStreams > 0 ? rawEnt.maxConcurrentStreams : 1,
    maxMaturityRating: rawEnt.maxMaturityRating ?? 'TV-MA',
    countryCode: typeof rawEnt.countryCode === 'string' && rawEnt.countryCode.trim() ? rawEnt.countryCode.trim().toUpperCase() : 'US',
  };

  const result = await event.dependencies.deviceAuthService.approveDeviceAuthorization(
    userCode,
    userId,
    entitlements,
    approve,
    event.correlationId,
  );

  return createSuccessfulResponse('Device activation updated', result, 200);
}

export async function exchangeDeviceTokenController(event: RequestWithDependencies): Promise<HttpResponse> {
  const deviceCode = typeof event.body?.deviceCode === 'string' ? event.body.deviceCode.trim() : '';
  if (!deviceCode) {
    return createFailedResponse('Invalid Request', 'Field "deviceCode" is required.', 400);
  }

  const tokens = await event.dependencies.deviceAuthService.exchangeDeviceCode(deviceCode, event.correlationId);

  return createSuccessfulResponse('Device tokens issued', tokens, 200);
}

export async function rotateRefreshTokenController(event: RequestWithDependencies): Promise<HttpResponse> {
  const familyId = typeof event.body?.familyId === 'string' ? event.body.familyId.trim() : '';
  const refreshToken = typeof event.body?.refreshToken === 'string' ? event.body.refreshToken.trim() : '';

  if (!familyId || !refreshToken) {
    return createFailedResponse('Invalid Request', 'Fields "familyId" and "refreshToken" are required.', 400);
  }

  const tokens = await event.dependencies.deviceAuthService.rotateRefreshToken(
    familyId,
    refreshToken,
    event.correlationId,
  );

  return createSuccessfulResponse('Token pair rotated', tokens, 200);
}
