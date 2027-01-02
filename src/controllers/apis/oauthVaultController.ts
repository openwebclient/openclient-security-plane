import { createFailedResponse, createSuccessfulResponse } from '#src/constants/envelopes';
import { HTTP_STATUS } from '#src/constants/httpStatus';
import type { RequestWithDependencies } from '#src/middleware/types';
import type { HttpResponse } from '#src/types/event';

/** Encrypts and stores a third-party partner OAuth credential (`PUT /v1/vault/tokens/{provider}`). */
export async function storeOAuthTokenController(event: RequestWithDependencies): Promise<HttpResponse> {
  const provider = event.pathParams['provider'] ?? '';
  const rawUserId = event.body?.['userId'];
  const rawAccessToken = event.body?.['accessToken'];
  const rawRefreshToken = event.body?.['refreshToken'];
  const rawScope = event.body?.['scope'];
  const rawExpiry = event.body?.['expiresAtEpochSec'];

  const userId = typeof rawUserId === 'string' ? rawUserId.trim() : '';
  const accessToken = typeof rawAccessToken === 'string' ? rawAccessToken.trim() : '';
  const refreshToken = typeof rawRefreshToken === 'string' ? rawRefreshToken.trim() : '';
  const scope = typeof rawScope === 'string' ? rawScope.trim() : 'presence:write';
  const expiresAtEpochSec = typeof rawExpiry === 'number' ? rawExpiry : 0;

  if (!provider || !userId || !accessToken || !refreshToken || expiresAtEpochSec <= 0) {
    return createFailedResponse(
      'Invalid Request',
      'Fields "provider", "userId", "accessToken", "refreshToken", and positive "expiresAtEpochSec" are required.',
      HTTP_STATUS.BAD_REQUEST,
    );
  }

  const status = await event.dependencies.oauthVaultService.storePartnerToken(
    userId,
    { provider, accessToken, refreshToken, scope, expiresAtEpochSec },
    event.correlationId,
  );

  return createSuccessfulResponse('Partner OAuth credential encrypted and stored', status, HTTP_STATUS.CREATED);
}

/** Returns non-secret partner OAuth vault connection metadata (`GET /v1/vault/tokens/{provider}/status`). */
export async function getOAuthStatusController(event: RequestWithDependencies): Promise<HttpResponse> {
  const provider = event.pathParams['provider'] ?? '';
  const userId = event.query['userId'] ?? '';

  if (!provider || !userId) {
    return createFailedResponse('Invalid Request', 'Parameters "provider" and "userId" are required.', HTTP_STATUS.BAD_REQUEST);
  }

  const status = await event.dependencies.oauthVaultService.getPartnerStatus(userId, provider);

  return createSuccessfulResponse('Partner OAuth vault status', status, HTTP_STATUS.OK);
}
