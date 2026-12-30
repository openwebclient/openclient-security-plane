import { PARTITION_PREFIXES } from '#src/constants/security';
import { SecurityDomainError } from '#src/errors/index';
import { DynamoConditionalCheckError, type DynamoDocumentStore, type DynamoRecord } from '#src/storage/dynamoClient';
import {
  DEVICE_ACTIVATION_LIMITS,
  DEVICE_ACTIVATION_SCHEMA_VERSION,
  type ActivationAuditAction,
  type ActivationAuditEntry,
} from './activationTypes.ts';

function isAuditAction(val: unknown): val is ActivationAuditAction {
  return (
    val === 'CHALLENGE_STARTED'
    || val === 'QR_GENERATED'
    || val === 'QR_VERIFIED'
    || val === 'CHALLENGE_APPROVED'
    || val === 'CHALLENGE_DENIED'
    || val === 'CODE_EXCHANGED'
    || val === 'CHALLENGE_REVOKED'
    || val === 'FINGERPRINT_MISMATCH'
    || val === 'RATE_LIMITED'
    || val === 'REPLAY_REJECTED'
  );
}

/**
 * Atomically claims a single-use QR nonce via conditional `attribute_not_exists` put.
 * Throws `409 QR_PAYLOAD_REPLAYED` if the nonce has already been consumed.
 */
export async function consumeQrNonceOnce(
  store: DynamoDocumentStore,
  nonce: string,
  challengeId: string,
  expiresAtEpochSec: number,
  nowEpochSec: number,
): Promise<void> {
  try {
    await store.putItem(
      {
        pk: `${PARTITION_PREFIXES.QR_NONCE}${nonce}`,
        sk: 'NONCE',
        ttl: expiresAtEpochSec,
        challengeId,
        consumedAtEpochSec: nowEpochSec,
      },
      { ifNotExists: true },
    );
  } catch (err: unknown) {
    if (err instanceof DynamoConditionalCheckError) {
      throw new SecurityDomainError(
        'Conflict',
        'QR_PAYLOAD_REPLAYED',
        'QR activation payload has already been consumed.',
        409,
      );
    }

    throw err;
  }
}

/**
 * Persists a sanitized activation audit entry under `ACTIVATION_AUDIT#<challengeId>`.
 */
export async function appendActivationAuditEntry(
  store: DynamoDocumentStore,
  entry: ActivationAuditEntry,
  ttlEpochSec: number,
): Promise<void> {
  await store.putItem({
    pk: `${PARTITION_PREFIXES.ACTIVATION_AUDIT}${entry.challengeId}`,
    sk: `${entry.timestamp}#${entry.auditId}`,
    ttl: ttlEpochSec,
    ...entry,
  });
}

function parseAuditRecord(raw: DynamoRecord): ActivationAuditEntry | null {
  const auditId = raw['auditId'];
  const challengeId = raw['challengeId'];
  const deviceId = raw['deviceId'];

  const action = raw['action'];
  const severity = raw['severity'];
  const timestamp = raw['timestamp'];
  const correlationId = raw['correlationId'];

  if (
    typeof auditId !== 'string'
    || typeof challengeId !== 'string'
    || typeof deviceId !== 'string'
    || !isAuditAction(action)
    || (severity !== 'INFO' && severity !== 'WARN' && severity !== 'HIGH')
    || typeof timestamp !== 'string'
    || typeof correlationId !== 'string'
  ) {
    return null;
  }

  return {
    schemaVersion: DEVICE_ACTIVATION_SCHEMA_VERSION,
    auditId,
    challengeId,
    deviceId,
    action,
    severity,
    ...(typeof raw['actorIpHash'] === 'string' ? { actorIpHash: raw['actorIpHash'] } : {}),
    ...(typeof raw['fingerprintHash'] === 'string' ? { fingerprintHash: raw['fingerprintHash'] } : {}),
    timestamp,
    correlationId,
    ...(typeof raw['reason'] === 'string' ? { reason: raw['reason'] } : {}),
  };
}

/**
 * Queries bounded activation audit entries for a given challenge ID.
 */
export async function listActivationAuditEntries(
  store: DynamoDocumentStore,
  challengeId: string,
): Promise<ReadonlyArray<ActivationAuditEntry>> {
  const records = await store.queryByPk(`${PARTITION_PREFIXES.ACTIVATION_AUDIT}${challengeId}`);
  const entries: ActivationAuditEntry[] = [];

  for (const raw of records) {
    const parsed = parseAuditRecord(raw);
    if (parsed) entries.push(parsed);
    if (entries.length >= DEVICE_ACTIVATION_LIMITS.maxAuditEntriesPerChallenge) break;
  }

  return entries;
}
