import { createFailedResponse, createSuccessfulResponse } from '#src/constants/envelopes';
import { HTTP_STATUS } from '#src/constants/httpStatus';
import { isMaturityRating, type MaturityRating } from '#src/constants/security';
import type { RequestWithDependencies } from '#src/middleware/types';
import type { HttpResponse } from '#src/types/event';

function extractBearerToken(headers: Readonly<Record<string, string | undefined>>): string {
  const raw = headers['authorization'] ?? headers['Authorization'] ?? '';
  return raw.startsWith('Bearer ') ? raw.slice(7).trim() : '';
}

function parseMaturityRating(val: unknown): MaturityRating | undefined {
  return isMaturityRating(val) ? val : undefined;
}

function parseStringArray(val: unknown): string[] | undefined {
  if (!Array.isArray(val)) return undefined;

  return val.filter((entry): entry is string => typeof entry === 'string');
}

const parseOptionalString = (val: unknown): string | undefined => {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed ? trimmed : undefined;
};

/** Authorizes media playback, enforces policy and stream concurrency, and issues signed edge cookies. */
export async function authorizePlaybackController(event: RequestWithDependencies): Promise<HttpResponse> {
  const accessToken = extractBearerToken(event.headers);
  const rawMediaId = event.body?.['mediaId'];
  const mediaId = typeof rawMediaId === 'string' ? rawMediaId.trim() : '';

  if (!accessToken) {
    return createFailedResponse('Unauthorized', 'Authorization Bearer token is required.', HTTP_STATUS.UNAUTHORIZED);
  }

  if (!mediaId) {
    return createFailedResponse('Invalid Request', 'Field "mediaId" is required.', HTTP_STATUS.BAD_REQUEST);
  }

  const maturityRating = parseMaturityRating(event.body?.['maturityRating']);
  const allowedCountries = parseStringArray(event.body?.['allowedCountries']);
  const deviceClass = parseOptionalString(event.body?.['deviceClass']);
  const allowedDeviceClasses = parseStringArray(event.body?.['allowedDeviceClasses']);

  const grant = await event.dependencies.playbackLeaseService.authorizePlayback(
    {
      accessToken,
      mediaId,
      requiresPremium: Boolean(event.body?.['requiresPremium']),
      ...(maturityRating !== undefined ? { maturityRating } : {}),
      ...(allowedCountries !== undefined ? { allowedCountries } : {}),
      ...(deviceClass !== undefined ? { deviceClass } : {}),
      ...(allowedDeviceClasses !== undefined ? { allowedDeviceClasses } : {}),
    },
    event.correlationId,
  );

  return createSuccessfulResponse('Playback authorized', grant, HTTP_STATUS.OK);
}

/** Extends the TTL of an active playback concurrency lease (`POST /v1/playback/heartbeat`). */
export async function heartbeatLeaseController(event: RequestWithDependencies): Promise<HttpResponse> {
  const rawUserId = event.body?.['userId'];
  const rawLeaseId = event.body?.['leaseId'];
  const userId = typeof rawUserId === 'string' ? rawUserId.trim() : '';
  const leaseId = typeof rawLeaseId === 'string' ? rawLeaseId.trim() : '';

  if (!userId || !leaseId) {
    return createFailedResponse('Invalid Request', 'Fields "userId" and "leaseId" are required.', HTTP_STATUS.BAD_REQUEST);
  }

  const result = await event.dependencies.playbackLeaseService.heartbeatLease(userId, leaseId);

  return createSuccessfulResponse('Playback lease extended', result, HTTP_STATUS.OK);
}

/** Releases an active playback concurrency lease (`DELETE /v1/playback/leases/{leaseId}`). */
export async function releaseLeaseController(event: RequestWithDependencies): Promise<HttpResponse> {
  const leaseId = event.pathParams['leaseId'] ?? '';
  const bodyUserId = event.body?.['userId'];
  const userId = event.query['userId'] ?? (typeof bodyUserId === 'string' ? bodyUserId : '');

  if (!leaseId || !userId) {
    return createFailedResponse('Invalid Request', 'Parameters "leaseId" and "userId" are required.', HTTP_STATUS.BAD_REQUEST);
  }

  await event.dependencies.playbackLeaseService.releaseLease(userId, leaseId);

  return createSuccessfulResponse('Playback lease released', { leaseId, released: true }, HTTP_STATUS.OK);
}
