import { createFailedResponse, createSuccessfulResponse } from '../../constants/envelopes.ts';
import type { RequestWithDependencies } from '../../middleware/pipeline.ts';
import type { HttpResponse } from '../../types/event.ts';

export async function storeOAuthTokenController(event: RequestWithDependencies): Promise<HttpResponse> {
  const provider = event.pathParams.provider ?? '';
  const userId = typeof event.body?.userId === 'string' ? event.body.userId.trim() : '';
  const accessToken = typeof event.body?.accessToken === 'string' ? event.body.accessToken.trim() : '';
  const refreshToken = typeof event.body?.refreshToken === 'string' ? event.body.refreshToken.trim() : '';
  const scope = typeof event.body?.scope === 'string' ? event.body.scope.trim() : 'presence:write';
  const expiresAtEpochSec = typeof event.body?.expiresAtEpochSec === 'number' ? event.body.expiresAtEpochSec : 0;

  if (!provider || !userId || !accessToken || !refreshToken || expiresAtEpochSec <= 0) {
    return createFailedResponse(
      'Invalid Request',
      'Fields "provider", "userId", "accessToken", "refreshToken", and positive "expiresAtEpochSec" are required.',
      400,
    );
  }

  const status = await event.dependencies.oauthVaultService.storePartnerToken(
    userId,
    { provider, accessToken, refreshToken, scope, expiresAtEpochSec },
    event.correlationId,
  );

  return createSuccessfulResponse('Partner OAuth credential encrypted and stored', status, 201);
}

export async function getOAuthStatusController(event: RequestWithDependencies): Promise<HttpResponse> {
  const provider = event.pathParams.provider ?? '';
  const userId = event.query.userId ?? '';

  if (!provider || !userId) {
    return createFailedResponse('Invalid Request', 'Parameters "provider" and "userId" are required.', 400);
  }

  const status = await event.dependencies.oauthVaultService.getPartnerStatus(userId, provider);

  return createSuccessfulResponse('Partner OAuth vault status', status, 200);
}
