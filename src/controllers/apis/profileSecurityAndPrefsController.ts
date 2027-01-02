import { createFailedResponse, createSuccessfulResponse } from '#src/constants/envelopes';
import { HTTP_STATUS } from '#src/constants/httpStatus';
import type { RequestWithDependencies } from '#src/middleware/types';
import type { CaptionSize, MaturityRating, PlaybackQuality } from '#src/profilePreferences/index';
import type { HttpResponse } from '#src/types/event';

function readIds(event: RequestWithDependencies): { accountId: string; profileId: string } | null {
  const accountId = event.pathParams?.['accountId'];
  const profileId = event.pathParams?.['profileId'];

  return accountId && profileId ? { accountId, profileId } : null;
}

/** Sets, rotates, or clears a profile parental-control PIN (`PUT /v1/profiles/{accountId}/{profileId}/pin`). */
export async function setProfilePinController(event: RequestWithDependencies): Promise<HttpResponse> {
  const ids = readIds(event);
  const body = event.body;
  if (!ids || !body || (body['newPin'] !== null && typeof body['newPin'] !== 'string')) {
    return createFailedResponse('Invalid Request', 'accountId, profileId, and newPin (string or null) are required.', HTTP_STATUS.BAD_REQUEST);
  }

  const currentPin = typeof body['currentPin'] === 'string' ? body['currentPin'] : undefined;
  const updated = await event.dependencies.profilePreferencesService.setProfilePin(ids.accountId, ids.profileId, {
    newPin: body['newPin'],
    ...(currentPin !== undefined ? { currentPin } : {}),
  });

  return createSuccessfulResponse('Profile PIN updated', updated, HTTP_STATUS.OK, { 'cache-control': 'no-store' });
}

/** Verifies a profile parental-control PIN (`POST /v1/profiles/{accountId}/{profileId}/pin/verify`). */
export async function verifyProfilePinController(event: RequestWithDependencies): Promise<HttpResponse> {
  const ids = readIds(event);
  const pin = event.body?.['pin'];
  if (!ids || typeof pin !== 'string') {
    return createFailedResponse('Invalid Request', 'accountId, profileId, and string pin are required.', HTTP_STATUS.BAD_REQUEST);
  }

  const result = await event.dependencies.profilePreferencesService.verifyProfilePin(ids.accountId, ids.profileId, pin);

  return createSuccessfulResponse('Profile PIN verification completed', result, result.verified ? HTTP_STATUS.OK : HTTP_STATUS.FORBIDDEN, {
    'cache-control': 'no-store',
  });
}

/** Enforces maturity-rating boundaries with optional PIN override (`POST /v1/profiles/{accountId}/{profileId}/ratings/check`). */
export async function checkContentRatingController(event: RequestWithDependencies): Promise<HttpResponse> {
  const ids = readIds(event);
  const contentRating = event.body?.['contentRating'];
  if (!ids || typeof contentRating !== 'string') {
    return createFailedResponse('Invalid Request', 'accountId, profileId, and contentRating are required.', HTTP_STATUS.BAD_REQUEST);
  }

  const pin = typeof event.body?.['pin'] === 'string' ? event.body['pin'] : undefined;
  const result = await event.dependencies.profilePreferencesService.checkContentRating(
    ids.accountId,
    ids.profileId,
    contentRating as MaturityRating,
    pin,
  );

  return createSuccessfulResponse('Content rating check passed', result, HTTP_STATUS.OK, { 'cache-control': 'no-store' });
}

/** Retrieves synced caption/playback preferences (`GET /v1/profiles/{accountId}/{profileId}/preferences`). */
export async function getPreferencesController(event: RequestWithDependencies): Promise<HttpResponse> {
  const ids = readIds(event);
  if (!ids) {
    return createFailedResponse('Invalid Request', 'accountId and profileId path parameters are required.', HTTP_STATUS.BAD_REQUEST);
  }

  const prefs = await event.dependencies.profilePreferencesService.getPreferences(ids.accountId, ids.profileId);

  return createSuccessfulResponse('Profile preferences retrieved', prefs, HTTP_STATUS.OK, { 'cache-control': 'no-store' });
}

/** Syncs caption and playback preferences across devices (`PUT /v1/profiles/{accountId}/{profileId}/preferences`). */
export async function syncPreferencesController(event: RequestWithDependencies): Promise<HttpResponse> {
  const ids = readIds(event);
  const body = event.body;
  if (!ids || !body) {
    return createFailedResponse('Invalid Request', 'accountId, profileId, and JSON body are required.', HTTP_STATUS.BAD_REQUEST);
  }

  const prefs = await event.dependencies.profilePreferencesService.syncPreferences(ids.accountId, ids.profileId, {
    ...(typeof body['captionsEnabled'] === 'boolean' ? { captionsEnabled: body['captionsEnabled'] } : {}),
    ...(typeof body['captionLanguage'] === 'string' ? { captionLanguage: body['captionLanguage'] } : {}),
    ...(typeof body['captionSize'] === 'string' ? { captionSize: body['captionSize'] as CaptionSize } : {}),
    ...(typeof body['audioLanguage'] === 'string' ? { audioLanguage: body['audioLanguage'] } : {}),
    ...(typeof body['autoplayNext'] === 'boolean' ? { autoplayNext: body['autoplayNext'] } : {}),
    ...(typeof body['playbackQuality'] === 'string' ? { playbackQuality: body['playbackQuality'] as PlaybackQuality } : {}),
    ...(typeof body['preferredPlaybackRate'] === 'number' ? { preferredPlaybackRate: body['preferredPlaybackRate'] } : {}),
    ...(typeof body['expectedRevision'] === 'number' ? { expectedRevision: body['expectedRevision'] } : {}),
  });

  return createSuccessfulResponse('Profile preferences synced', prefs, HTTP_STATUS.OK, { 'cache-control': 'no-store' });
}
