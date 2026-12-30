import type { DynamoRecord } from '#src/storage/dynamoClient';
import type { UserEntitlements } from '#src/types/domain';
import type { StoredDeviceRecord, StoredTokenFamily } from './serviceHelpers.ts';

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/** Validates and parses a `UserEntitlements` payload from DynamoDB or JWT claims. */
export function parseEntitlementsRecord(val: unknown): UserEntitlements | null {
  if (!isPlainRecord(val)) return null;

  const isPremium = val['isPremium'];
  const maxConcurrentStreams = val['maxConcurrentStreams'];
  const maxMaturityRating = val['maxMaturityRating'];
  const countryCode = val['countryCode'];

  if (
    typeof isPremium !== 'boolean'
    || typeof maxConcurrentStreams !== 'number'
    || typeof countryCode !== 'string'
    || (maxMaturityRating !== 'G' && maxMaturityRating !== 'PG' && maxMaturityRating !== 'PG-13' && maxMaturityRating !== 'TV-MA')
  ) {
    return null;
  }

  return { isPremium, maxConcurrentStreams, maxMaturityRating, countryCode };
}

/** Parses and validates a DynamoDB user-code link record. */
export function parseDeviceCodeLink(raw: DynamoRecord | null): (DynamoRecord & { deviceCode: string }) | null {
  if (!raw || typeof raw['deviceCode'] !== 'string') return null;

  return { ...raw, deviceCode: raw['deviceCode'] };
}

/** Parses and validates a stored RFC 8628 device authorization record. */
export function parseStoredDeviceRecord(raw: DynamoRecord | null): StoredDeviceRecord | null {
  if (!raw) return null;

  const deviceCode = raw['deviceCode'];
  const userCode = raw['userCode'];
  const verificationUri = raw['verificationUri'];
  const verificationUriComplete = raw['verificationUriComplete'];
  const deviceId = raw['deviceId'];
  const clientClass = raw['clientClass'];

  const status = raw['status'];
  const expiresAtEpochSec = raw['expiresAtEpochSec'];
  const intervalSec = raw['intervalSec'];

  if (
    typeof deviceCode !== 'string'
    || typeof userCode !== 'string'
    || typeof verificationUri !== 'string'
    || typeof verificationUriComplete !== 'string'
    || typeof deviceId !== 'string'
    || typeof clientClass !== 'string'
    || (status !== 'PENDING' && status !== 'APPROVED' && status !== 'DENIED' && status !== 'REVOKED')
    || typeof expiresAtEpochSec !== 'number'
    || typeof intervalSec !== 'number'
  ) {
    return null;
  }

  const challengeId = typeof raw['challengeId'] === 'string' ? raw['challengeId'] : undefined;
  const fingerprintHash = typeof raw['fingerprintHash'] === 'string' ? raw['fingerprintHash'] : undefined;
  const userId = typeof raw['userId'] === 'string' ? raw['userId'] : undefined;
  const entitlements = parseEntitlementsRecord(raw['entitlements']) ?? undefined;

  return {
    ...raw,
    deviceCode,
    userCode,
    verificationUri,
    verificationUriComplete,
    deviceId,
    clientClass,
    status,
    expiresAtEpochSec,
    intervalSec,
    ...(challengeId !== undefined ? { challengeId } : {}),
    ...(fingerprintHash !== undefined ? { fingerprintHash } : {}),
    ...(userId !== undefined ? { userId } : {}),
    ...(entitlements !== undefined ? { entitlements } : {}),
  };
}

/** Parses and validates a stored refresh-token family record. */
export function parseStoredTokenFamily(raw: DynamoRecord | null): StoredTokenFamily | null {
  if (!raw) return null;

  const familyId = raw['familyId'];
  const userId = raw['userId'];
  const deviceId = raw['deviceId'];
  const entitlements = parseEntitlementsRecord(raw['entitlements']);
  const generation = raw['generation'];

  const activeTokenHash = raw['activeTokenHash'];
  const prevRaw = raw['previousTokenHashes'];
  const revoked = raw['revoked'];

  if (
    typeof familyId !== 'string'
    || typeof userId !== 'string'
    || typeof deviceId !== 'string'
    || !entitlements
    || typeof generation !== 'number'
    || typeof activeTokenHash !== 'string'
    || !Array.isArray(prevRaw)
    || typeof revoked !== 'boolean'
  ) {
    return null;
  }

  const previousTokenHashes = prevRaw.filter((item): item is string => typeof item === 'string');

  return { ...raw, familyId, userId, deviceId, entitlements, generation, activeTokenHash, previousTokenHashes, revoked };
}
