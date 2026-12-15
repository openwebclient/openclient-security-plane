import { createFailedResponse, createSuccessfulResponse } from '../../constants/envelopes.ts';
import type { RequestWithDependencies } from '../../middleware/pipeline.ts';
import type { HttpResponse } from '../../types/event.ts';

function extractBearerToken(headers: Readonly<Record<string, string | undefined>>): string {
  const raw = headers.authorization ?? headers.Authorization ?? '';
  return raw.startsWith('Bearer ') ? raw.slice(7).trim() : '';
}

export async function authorizePlaybackController(event: RequestWithDependencies): Promise<HttpResponse> {
  const accessToken = extractBearerToken(event.headers);
  const mediaId = typeof event.body?.mediaId === 'string' ? event.body.mediaId.trim() : '';

  if (!accessToken) {
    return createFailedResponse('Unauthorized', 'Authorization Bearer token is required.', 401);
  }

  if (!mediaId) {
    return createFailedResponse('Invalid Request', 'Field "mediaId" is required.', 400);
  }

  const grant = await event.dependencies.playbackLeaseService.authorizePlayback(
    {
      accessToken,
      mediaId,
      requiresPremium: Boolean(event.body?.requiresPremium),
      maturityRating: event.body?.maturityRating as 'G' | 'PG' | 'PG-13' | 'TV-MA' | undefined,
      allowedCountries: Array.isArray(event.body?.allowedCountries)
        ? (event.body?.allowedCountries as string[])
        : undefined,
    },
    event.correlationId,
  );

  return createSuccessfulResponse('Playback authorized', grant, 200);
}

export async function heartbeatLeaseController(event: RequestWithDependencies): Promise<HttpResponse> {
  const userId = typeof event.body?.userId === 'string' ? event.body.userId.trim() : '';
  const leaseId = typeof event.body?.leaseId === 'string' ? event.body.leaseId.trim() : '';

  if (!userId || !leaseId) {
    return createFailedResponse('Invalid Request', 'Fields "userId" and "leaseId" are required.', 400);
  }

  const result = await event.dependencies.playbackLeaseService.heartbeatLease(userId, leaseId);

  return createSuccessfulResponse('Playback lease extended', result, 200);
}

export async function releaseLeaseController(event: RequestWithDependencies): Promise<HttpResponse> {
  const leaseId = event.pathParams.leaseId ?? '';
  const userId = event.query.userId ?? (typeof event.body?.userId === 'string' ? event.body.userId : '');

  if (!leaseId || !userId) {
    return createFailedResponse('Invalid Request', 'Parameters "leaseId" and "userId" are required.', 400);
  }

  await event.dependencies.playbackLeaseService.releaseLease(userId, leaseId);

  return createSuccessfulResponse('Playback lease released', { leaseId, released: true }, 200);
}
