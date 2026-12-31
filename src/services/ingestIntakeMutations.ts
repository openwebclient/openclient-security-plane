import {
  INGEST_INTAKE_ERROR_CODES,
  INGEST_INTAKE_STATUSES,
  INGEST_MALWARE_SCAN_STATUSES,
  type IngestIntakeSubmitInput,
  type IngestManifestRecord,
  type IngestUploadFinalizeInput,
} from '#contracts/index';
import { SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import {
  INGEST_INTAKE_PARTITION_PREFIX,
  IngestIntakeError,
  validateMagicBytesForContentType,
  verifyContentAddressedObjectKey,
} from '#src/ingestIntake/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import { parseIngestManifestRecord, toManifestDynamoRecord } from './ingestIntakeParsers.ts';

/** Loads an ingestion manifest record for `(tenantId, assetId)` or returns `null`. */
export async function loadIngestManifest(
  store: DynamoDocumentStore,
  tenantId: string,
  assetId: string,
): Promise<IngestManifestRecord | null> {
  const pk = `${INGEST_INTAKE_PARTITION_PREFIX.ASSET}${tenantId.trim()}#${assetId.trim()}`;

  return parseIngestManifestRecord(await store.getItem(pk, 'MANIFEST', true));
}

/** Creates a new manifest record or verifies immutable key/checksum parity if it already exists. */
export async function ensureIngestManifestRecord(
  store: DynamoDocumentStore,
  input: IngestIntakeSubmitInput,
  assetId: string,
  objectKey: string,
  nowIso: string,
  schemaVersion: string,
): Promise<IngestManifestRecord> {
  const existing = await loadIngestManifest(store, input.tenantId, assetId);
  if (existing) {
    if (existing.objectKey !== objectKey || existing.checksumSha256 !== input.checksumSha256) {
      throw new IngestIntakeError({
        code: INGEST_INTAKE_ERROR_CODES.IMMUTABLE_KEY_VIOLATION,
        message: 'Existing content-addressed asset has conflicting immutable key or checksum.',
      });
    }
    return existing;
  }

  const manifest: IngestManifestRecord = {
    schemaVersion,
    assetId,
    tenantId: input.tenantId,
    idempotencyKey: input.idempotencyKey,
    objectKey,
    filename: input.filename,
    contentType: input.contentType,
    fileSizeBytes: input.fileSizeBytes,
    checksumSha256: input.checksumSha256,
    status: INGEST_INTAKE_STATUSES.PENDING_UPLOAD,
    malwareScanStatus: INGEST_MALWARE_SCAN_STATUSES.PENDING,
    createdAt: nowIso,
    updatedAt: nowIso,
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.tags !== undefined ? { tags: input.tags } : {}),
  };

  await store.putItem(toManifestDynamoRecord(manifest), { ifNotExists: true });
  return manifest;
}

/** Verifies size, checksum, magic bytes, and malware scan status; quarantines on failure. */
export async function verifyAndFinalizeIngestManifest(
  store: DynamoDocumentStore,
  manifest: IngestManifestRecord,
  input: IngestUploadFinalizeInput,
  nowIso: string,
  emitAudit: (record: SecurityAuditRecord) => void,
): Promise<IngestManifestRecord> {
  if (!verifyContentAddressedObjectKey(manifest.objectKey, manifest.checksumSha256)) {
    throw new IngestIntakeError({ code: INGEST_INTAKE_ERROR_CODES.IMMUTABLE_KEY_VIOLATION, message: 'Manifest objectKey violates content-addressed SHA-256 invariant.' });
  }
  if (input.observedSizeBytes !== manifest.fileSizeBytes) {
    throw new IngestIntakeError({ code: INGEST_INTAKE_ERROR_CODES.FILE_TOO_LARGE, message: `Uploaded size ${input.observedSizeBytes} does not match declared size ${manifest.fileSizeBytes}.` });
  }
  if (input.observedChecksumSha256 !== manifest.checksumSha256) {
    throw new IngestIntakeError({ code: INGEST_INTAKE_ERROR_CODES.INVALID_CHECKSUM, message: 'Uploaded object SHA-256 checksum does not match declared manifest checksum.' });
  }

  const malwareBad =
    input.malwareScanStatus === INGEST_MALWARE_SCAN_STATUSES.INFECTED ||
    input.malwareScanStatus === INGEST_MALWARE_SCAN_STATUSES.ERROR;
  const magicOk = validateMagicBytesForContentType(manifest.contentType, input.magicBytesHex);

  if (malwareBad || !magicOk) {
    const quarantined: IngestManifestRecord = {
      ...manifest,
      status: INGEST_INTAKE_STATUSES.QUARANTINED,
      malwareScanStatus: input.malwareScanStatus,
      updatedAt: nowIso,
    };
    await store.putItem(toManifestDynamoRecord(quarantined));

    emitAudit({
      eventType: SECURITY_AUDIT_EVENTS.INGEST_UPLOAD_QUARANTINED,
      timestamp: nowIso,
      correlationId: manifest.assetId,
      severity: 'WARN',
      details: { tenantId: manifest.tenantId, assetId: manifest.assetId, malwareScanStatus: input.malwareScanStatus, magicOk },
    });

    throw new IngestIntakeError({
      code: INGEST_INTAKE_ERROR_CODES.MALWARE_OR_TYPE_REJECTED,
      message: malwareBad ? 'Upload rejected by malware scanner.' : 'Upload magic bytes do not match declared contentType.',
    });
  }

  const nextStatus =
    input.malwareScanStatus === INGEST_MALWARE_SCAN_STATUSES.CLEAN
      ? INGEST_INTAKE_STATUSES.READY
      : INGEST_INTAKE_STATUSES.VALIDATED;
  const updated: IngestManifestRecord = {
    ...manifest,
    status: nextStatus,
    malwareScanStatus: input.malwareScanStatus,
    updatedAt: nowIso,
  };
  await store.putItem(toManifestDynamoRecord(updated));

  emitAudit({
    eventType: SECURITY_AUDIT_EVENTS.INGEST_UPLOAD_FINALIZED,
    timestamp: nowIso,
    correlationId: manifest.assetId,
    severity: 'INFO',
    details: { tenantId: manifest.tenantId, assetId: manifest.assetId, status: updated.status },
  });

  return updated;
}
