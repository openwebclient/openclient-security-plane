import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import {
  parsePreferencesRecord,
  parseProfileRecord,
  toPrefsPk,
  toPrefsSk,
  toProfilePk,
  toProfileSk,
} from './profileParsers.ts';
import type { ProfilePreferences, ProfileRecord } from './profileTypes.ts';

export async function loadProfile(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
): Promise<ProfileRecord | null> {
  return parseProfileRecord(await store.getItem(toProfilePk(accountId), toProfileSk(profileId)));
}

export async function listAccountProfiles(
  store: DynamoDocumentStore,
  accountId: string,
): Promise<ReadonlyArray<ProfileRecord>> {
  const rows = await store.queryByPk(toProfilePk(accountId));
  const parsed = rows
    .map((row) => parseProfileRecord(row))
    .filter((item): item is ProfileRecord => item !== null);

  return parsed.sort((a, b) =>
    a.createdAtEpochSec !== b.createdAtEpochSec
      ? a.createdAtEpochSec - b.createdAtEpochSec
      : a.profileId.localeCompare(b.profileId),
  );
}

export async function saveProfile(store: DynamoDocumentStore, profile: ProfileRecord): Promise<void> {
  await store.putItem({
    pk: toProfilePk(profile.accountId),
    sk: toProfileSk(profile.profileId),
    ...profile,
  });
}

export async function deleteProfileAndPrefs(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
): Promise<void> {
  await Promise.all([
    store.deleteItem(toProfilePk(accountId), toProfileSk(profileId)),
    store.deleteItem(toPrefsPk(accountId), toPrefsSk(profileId)),
  ]);
}

export async function loadPreferences(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
): Promise<ProfilePreferences | null> {
  return parsePreferencesRecord(await store.getItem(toPrefsPk(accountId), toPrefsSk(profileId)));
}

export async function savePreferences(
  store: DynamoDocumentStore,
  prefs: ProfilePreferences,
): Promise<void> {
  await store.putItem({
    pk: toPrefsPk(prefs.accountId),
    sk: toPrefsSk(prefs.profileId),
    ...prefs,
  });
}
