import { createFailedResponse, createSuccessfulResponse } from '#src/constants/envelopes';
import { HTTP_STATUS } from '#src/constants/httpStatus';
import type { RequestWithDependencies } from '#src/middleware/types';
import type { MaturityRating } from '#src/profilePreferences/index';
import type { HttpResponse } from '#src/types/event';

function readOptionalString(body: Readonly<Record<string, unknown>>, key: string): string | undefined {
  const val = body[key];

  return typeof val === 'string' ? val : undefined;
}

/** Creates a new profile under an account (`POST /v1/profiles`). */
export async function createProfileController(event: RequestWithDependencies): Promise<HttpResponse> {
  const body = event.body;
  const accountId = body ? readOptionalString(body, 'accountId') : undefined;
  const displayName = body ? readOptionalString(body, 'displayName') : undefined;
  if (!body || !accountId || !displayName) {
    return createFailedResponse('Invalid Request', 'Fields accountId and displayName are required.', HTTP_STATUS.BAD_REQUEST);
  }

  const avatarId = readOptionalString(body, 'avatarId');
  const locale = readOptionalString(body, 'locale');
  const maturityRating = readOptionalString(body, 'maturityRating') as MaturityRating | undefined;
  const pin = readOptionalString(body, 'pin');
  const isKids = typeof body['isKids'] === 'boolean' ? body['isKids'] : undefined;

  const created = await event.dependencies.profilePreferencesService.createProfile({
    accountId,
    displayName,
    ...(avatarId !== undefined ? { avatarId } : {}),
    ...(locale !== undefined ? { locale } : {}),
    ...(maturityRating !== undefined ? { maturityRating } : {}),
    ...(isKids !== undefined ? { isKids } : {}),
    ...(pin !== undefined ? { pin } : {}),
  });

  return createSuccessfulResponse('Profile created', created, HTTP_STATUS.CREATED, { 'cache-control': 'no-store' });
}

/** Lists all profiles for an account (`GET /v1/profiles/{accountId}`). */
export async function listProfilesController(event: RequestWithDependencies): Promise<HttpResponse> {
  const accountId = event.pathParams?.['accountId'];
  if (!accountId) {
    return createFailedResponse('Invalid Request', 'accountId path parameter is required.', HTTP_STATUS.BAD_REQUEST);
  }

  const profiles = await event.dependencies.profilePreferencesService.listProfiles(accountId);

  return createSuccessfulResponse('Profiles listed', { accountId, profiles }, HTTP_STATUS.OK, { 'cache-control': 'no-store' });
}

/** Retrieves a single profile (`GET /v1/profiles/{accountId}/{profileId}`). */
export async function getProfileController(event: RequestWithDependencies): Promise<HttpResponse> {
  const accountId = event.pathParams?.['accountId'];
  const profileId = event.pathParams?.['profileId'];
  if (!accountId || !profileId) {
    return createFailedResponse('Invalid Request', 'accountId and profileId path parameters are required.', HTTP_STATUS.BAD_REQUEST);
  }

  const profile = await event.dependencies.profilePreferencesService.getProfile(accountId, profileId);

  return createSuccessfulResponse('Profile retrieved', profile, HTTP_STATUS.OK, { 'cache-control': 'no-store' });
}

/** Updates profile metadata (`PATCH /v1/profiles/{accountId}/{profileId}`). */
export async function updateProfileController(event: RequestWithDependencies): Promise<HttpResponse> {
  const accountId = event.pathParams?.['accountId'];
  const profileId = event.pathParams?.['profileId'];
  const body = event.body;
  if (!accountId || !profileId || !body) {
    return createFailedResponse('Invalid Request', 'accountId, profileId, and JSON body are required.', HTTP_STATUS.BAD_REQUEST);
  }

  const displayName = readOptionalString(body, 'displayName');
  const avatarId = readOptionalString(body, 'avatarId');
  const locale = readOptionalString(body, 'locale');
  const maturityRating = readOptionalString(body, 'maturityRating') as MaturityRating | undefined;
  const isKids = typeof body['isKids'] === 'boolean' ? body['isKids'] : undefined;

  const updated = await event.dependencies.profilePreferencesService.updateProfile(accountId, profileId, {
    ...(displayName !== undefined ? { displayName } : {}),
    ...(avatarId !== undefined ? { avatarId } : {}),
    ...(locale !== undefined ? { locale } : {}),
    ...(maturityRating !== undefined ? { maturityRating } : {}),
    ...(isKids !== undefined ? { isKids } : {}),
  });

  return createSuccessfulResponse('Profile updated', updated, HTTP_STATUS.OK, { 'cache-control': 'no-store' });
}

/** Deletes a profile and its preferences (`DELETE /v1/profiles/{accountId}/{profileId}`). */
export async function deleteProfileController(event: RequestWithDependencies): Promise<HttpResponse> {
  const accountId = event.pathParams?.['accountId'];
  const profileId = event.pathParams?.['profileId'];
  if (!accountId || !profileId) {
    return createFailedResponse('Invalid Request', 'accountId and profileId path parameters are required.', HTTP_STATUS.BAD_REQUEST);
  }

  const result = await event.dependencies.profilePreferencesService.deleteProfile(accountId, profileId);

  return createSuccessfulResponse('Profile deleted', result, HTTP_STATUS.OK, { 'cache-control': 'no-store' });
}
