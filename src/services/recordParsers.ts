import type { DynamoRecord } from '#src/storage/dynamoClient';
import {
  parseDeviceCodeLink,
  parseEntitlementsRecord,
  parseStoredDeviceRecord,
  parseStoredTokenFamily,
} from './deviceRecordParsers.ts';
import type {
  AccessTokenClaims,
  StoredLeaseRecord,
  StoredVaultRecord,
} from './serviceHelpers.ts';

export {
  parseDeviceCodeLink,
  parseEntitlementsRecord,
  parseStoredDeviceRecord,
  parseStoredTokenFamily,
};

/** Parses and validates verified JWT claims for playback authorization. */
export function parseAccessTokenClaims(claims: Record<string, unknown>): AccessTokenClaims | null {
  const sub = claims['sub'];
  const deviceId = claims['deviceId'];
  const entitlements = parseEntitlementsRecord(claims['entitlements']);
  if (typeof sub !== 'string' || typeof deviceId !== 'string' || !entitlements) return null;

  return { ...claims, sub, deviceId, entitlements };
}

/** Parses and validates a stored playback lease DynamoDB record. */
export function parseStoredLeaseRecord(raw: DynamoRecord | null): StoredLeaseRecord | null {
  if (!raw) return null;

  const leaseId = raw['leaseId'];
  const userId = raw['userId'];
  const deviceId = raw['deviceId'];
  const mediaId = raw['mediaId'];

  if (
    typeof leaseId !== 'string'
    || typeof userId !== 'string'
    || typeof deviceId !== 'string'
    || typeof mediaId !== 'string'
  ) {
    return null;
  }

  return { ...raw, leaseId, userId, deviceId, mediaId };
}

/** Parses and validates a stored OAuth vault DynamoDB record. */
export function parseStoredVaultRecord(raw: DynamoRecord | null): StoredVaultRecord | null {
  if (!raw) return null;

  const userId = raw['userId'];
  const provider = raw['provider'];
  const scope = raw['scope'];
  const expiresAtEpochSec = raw['expiresAtEpochSec'];
  const encryptedPayload = raw['encryptedPayload'];

  if (
    typeof userId !== 'string'
    || typeof provider !== 'string'
    || typeof scope !== 'string'
    || typeof expiresAtEpochSec !== 'number'
    || typeof encryptedPayload !== 'string'
  ) {
    return null;
  }

  return { ...raw, userId, provider, scope, expiresAtEpochSec, encryptedPayload };
}
