import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { signJwt, verifyJwt } from '#src/crypto/tokenUtils';
import { assertPlaybackPolicy } from '#src/services/serviceHelpers';
import type { DynamoDocumentStore, DynamoRecord } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { UserEntitlements } from '#src/types/domain';
import type { OttCatalogItem } from './ottCatalogFixtures.ts';

/** Input contract for acquiring an OTT concurrent-stream lease and signed playback token. */
export interface OttPlaybackStartInput {
  readonly accountId: string;
  readonly profileId: string;
  readonly deviceId: string;
  readonly deviceClass: string;
  readonly entitlements: UserEntitlements;
  readonly item: OttCatalogItem;
}

/** Deterministic schema-versioned playback session grant returned by `OttSessionEntitlementService`. */
export interface OttPlaybackSessionGrant {
  readonly schemaVersion: '1.0.0';
  readonly leaseId: string;
  readonly itemId: string;
  readonly playbackToken: string;
  readonly expiresAtEpochSec: number;
  readonly activeStreams: number;
  readonly maxConcurrentStreams: number;
}

/** Result returned when extending an active OTT playback session heartbeat. */
export interface OttHeartbeatResult {
  readonly schemaVersion: '1.0.0';
  readonly ok: true;
  readonly itemId: string;
  readonly leaseId: string | null;
  readonly expiresAtEpochSec: number | null;
  readonly activeStreams: number;
}

/** Result returned when releasing an active OTT playback session. */
export interface OttReleaseSessionResult {
  readonly released: true;
  readonly itemId: string;
  readonly activeStreams: number;
}

/** Verified short-TTL playback JWT claims after KMS signature and optional lease verification. */
export interface VerifiedOttPlaybackToken {
  readonly accountId: string;
  readonly profileId: string;
  readonly deviceId: string;
  readonly deviceClass: string;
  readonly itemId: string;
  readonly leaseId: string;
  readonly kid: string;
  readonly expiresAtEpochSec: number;
}

/** Deterministic offline download entitlement grant signed by KMS. */
export interface OttOfflineEntitlementGrant {
  readonly schemaVersion: '1.0.0';
  readonly itemId: string;
  readonly licenseToken: string;
  readonly streamUrl: string;
  readonly expiresInSec: number;
  readonly expiresAtEpochSec: number;
}

/** Stored DynamoDB record representing an active OTT concurrent-stream lease. */
export interface StoredOttLease extends DynamoRecord {
  leaseId: string;
  accountId: string;
  profileId: string;
  deviceId: string;
  deviceClass: string;
  itemId: string;
}

const OFFLINE_ENTITLEMENT_TTL_SEC = 172_800;

export function parseOttLease(record: DynamoRecord | null): StoredOttLease | null {
  if (!record) return null;
  const { pk, sk, leaseId, accountId, profileId, deviceId, deviceClass, itemId } = record;
  if (
    typeof pk !== 'string' || typeof sk !== 'string' || typeof leaseId !== 'string' ||
    typeof accountId !== 'string' || typeof deviceId !== 'string' || typeof itemId !== 'string'
  ) {
    return null;
  }

  return {
    ...record,
    pk,
    sk,
    leaseId,
    accountId,
    profileId: typeof profileId === 'string' ? profileId : 'prof-main',
    deviceId,
    deviceClass: typeof deviceClass === 'string' ? deviceClass : 'web',
    itemId,
  };
}

export function toOttPolicyInput(input: OttPlaybackStartInput, accessToken: string) {
  return {
    accessToken,
    mediaId: input.item.id,
    deviceClass: input.deviceClass,
    ...(input.item.requiresPremium !== undefined ? { requiresPremium: input.item.requiresPremium } : {}),
    ...(input.item.maturityRating !== undefined ? { maturityRating: input.item.maturityRating } : {}),
    ...(input.item.allowedCountries !== undefined ? { allowedCountries: input.item.allowedCountries } : {}),
    ...(input.item.allowedDeviceClasses !== undefined ? { allowedDeviceClasses: input.item.allowedDeviceClasses } : {}),
  };
}

export async function verifyOttPlaybackJwt(
  config: SecurityPlaneConfig,
  store: DynamoDocumentStore,
  cryptoProvider: KmsCryptoProvider,
  nowEpochSec: number,
  token: string,
  checkActiveLease = false,
): Promise<VerifiedOttPlaybackToken | null> {
  const verified = await verifyJwt(token, cryptoProvider, nowEpochSec);
  if (!verified || verified.claims['iss'] !== config.issuer || verified.claims['aud'] !== 'openclient-playback-edge') {
    return null;
  }

  const { sub, profileId, deviceId, deviceClass, itemId, leaseId, exp } = verified.claims;
  if (typeof sub !== 'string' || typeof itemId !== 'string' || typeof leaseId !== 'string') {
    return null;
  }

  if (checkActiveLease) {
    const active = parseOttLease(await store.getItem(`OTT_USER#${sub}`, `STREAM_LEASE#${leaseId}`, true));
    if (!active) return null;
  }

  return {
    accountId: sub,
    profileId: typeof profileId === 'string' ? profileId : 'prof-main',
    deviceId: typeof deviceId === 'string' ? deviceId : 'dev-default',
    deviceClass: typeof deviceClass === 'string' ? deviceClass : 'web',
    itemId,
    leaseId,
    kid: verified.header.kid,
    expiresAtEpochSec: typeof exp === 'number' ? exp : 0,
  };
}

export async function mintOfflineEntitlementGrant(
  config: SecurityPlaneConfig,
  cryptoProvider: KmsCryptoProvider,
  nowEpochSec: number,
  input: OttPlaybackStartInput,
): Promise<OttOfflineEntitlementGrant> {
  assertPlaybackPolicy(toOttPolicyInput(input, 'ott-offline'), input.entitlements, () => {});
  const expiresAtEpochSec = nowEpochSec + OFFLINE_ENTITLEMENT_TTL_SEC;
  const licenseToken = await signJwt(
    {
      iss: config.issuer,
      aud: 'openclient-offline-entitlement',
      sub: input.accountId,
      profileId: input.profileId,
      deviceId: input.deviceId,
      deviceClass: input.deviceClass,
      itemId: input.item.id,
      iat: nowEpochSec,
      exp: expiresAtEpochSec,
    },
    cryptoProvider,
  );

  return {
    schemaVersion: '1.0.0',
    itemId: input.item.id,
    licenseToken,
    streamUrl: input.item.streamUrl,
    expiresInSec: OFFLINE_ENTITLEMENT_TTL_SEC,
    expiresAtEpochSec,
  };
}
