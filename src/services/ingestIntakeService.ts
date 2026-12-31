import {
  INGEST_INTAKE_ERROR_CODES,
  INGEST_INTAKE_SCHEMA_VERSION,
  INGEST_INTAKE_STATUSES,
  INGEST_MALWARE_SCAN_STATUSES,
  type IngestIntakeSubmitInput,
  type IngestIntakeSubmitResult,
  type IngestManifestRecord,
  type IngestUploadFinalizeResult,
} from '#contracts/index';
import { SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import {
  buildContentAddressedObjectKey,
  computeDeterministicAssetId,
  computeSubmitRequestDigest,
  createDeterministicPresigner,
  INGEST_INTAKE_LIMITS,
  INGEST_INTAKE_PARTITION_PREFIX,
  INGEST_INTAKE_POLICY_DEFAULTS,
  IngestIntakeError,
  type IngestIntakePolicy,
  type UploadPresignerPort,
  validateIngestFinalizeInput,
  validateIngestSubmitInput,
  validateMagicBytesForContentType,
  verifyContentAddressedObjectKey,
} from '#src/ingestIntake/index';
import { ConditionalWriteConflictError } from '#src/ports/storagePort';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { SecurityAuditRecord } from '#src/types/event';
import {
  parseIngestIdempotencyRecord,
  parseIngestManifestRecord,
  toManifestDynamoRecord,
} from './ingestIntakeParsers.ts';

/**
 * Ingestion intake service enforcing idempotency keys, content-addressed S3 keys,
 * constrained presigned upload grants, and fail-closed checksum/malware/type verification.
 */
export class IngestIntakeService {
  private readonly store: DynamoDocumentStore;
  private readonly nowEpochSec: () => number;
  private readonly emitAudit: (record: SecurityAuditRecord) => void;
  private readonly presigner: UploadPresignerPort;
  private readonly policy: IngestIntakePolicy;

  constructor(
    config: SecurityPlaneConfig,
    store: DynamoDocumentStore,
    nowEpochSec: () => number,
    emitAudit: (record: SecurityAuditRecord) => void,
    presigner?: UploadPresignerPort,
    policy: IngestIntakePolicy = INGEST_INTAKE_POLICY_DEFAULTS,
  ) {
    this.store = store;
    this.nowEpochSec = nowEpochSec;
    this.emitAudit = emitAudit;
    this.policy = policy;
    this.presigner =
      presigner ?? createDeterministicPresigner(`https://${config.cloudfrontDomain}/ingest-upload`, config.signingKeyId);
  }

  async submitUpload(rawInput: unknown): Promise<IngestIntakeSubmitResult> {
    const input = validateIngestSubmitInput(rawInput, this.policy);
    const nowSec = this.nowEpochSec();
    const nowIso = new Date(nowSec * 1000).toISOString();
    const requestDigest = computeSubmitRequestDigest(input);
    const idemPk = `${INGEST_INTAKE_PARTITION_PREFIX.IDEMPOTENCY}${input.tenantId}#${input.idempotencyKey}`;

    const existingIdem = parseIngestIdempotencyRecord(await this.store.getItem(idemPk, 'IDEMPOTENCY', true));
    if (existingIdem) {
      return this.resolveExistingIdempotency(existingIdem, requestDigest, nowSec);
    }

    const assetId = computeDeterministicAssetId(input.tenantId, input.checksumSha256);
    const objectKey = buildContentAddressedObjectKey(input.checksumSha256, input.filename);

    try {
      await this.store.putItem(
        {
          pk: idemPk,
          sk: 'IDEMPOTENCY',
          tenantId: input.tenantId,
          idempotencyKey: input.idempotencyKey,
          assetId,
          requestDigest,
          createdAt: nowIso,
          ttl: nowSec + this.policy.idempotencyTtlSec,
        },
        { ifNotExists: true },
      );
    } catch (err) {
      if (err instanceof ConditionalWriteConflictError) {
        const raced = parseIngestIdempotencyRecord(await this.store.getItem(idemPk, 'IDEMPOTENCY', true));
        if (raced) return this.resolveExistingIdempotency(raced, requestDigest, nowSec);
      }
      throw err;
    }

    const manifest = await this.ensureManifestRecord(input, assetId, objectKey, nowIso);
    const uploadGrant = this.presigner.presignPut({
      objectKey: manifest.objectKey,
      contentType: manifest.contentType,
      fileSizeBytes: manifest.fileSizeBytes,
      checksumSha256: manifest.checksumSha256,
      expiresAtEpochSec: nowSec + this.policy.presignTtlSec,
    });

    this.emitAudit({
      eventType: SECURITY_AUDIT_EVENTS.INGEST_UPLOAD_PRESIGNED,
      timestamp: nowIso,
      correlationId: input.correlationId ?? manifest.assetId,
      severity: 'INFO',
      details: { tenantId: input.tenantId, assetId: manifest.assetId, objectKey: manifest.objectKey, contentType: manifest.contentType },
    });

    return { schemaVersion: INGEST_INTAKE_SCHEMA_VERSION, deduplicated: false, manifest, uploadGrant };
  }

  async finalizeUpload(rawInput: unknown): Promise<IngestUploadFinalizeResult> {
    const input = validateIngestFinalizeInput(rawInput);
    const manifest = await this.getManifest(input.tenantId, input.assetId);
    if (!manifest) {
      throw new IngestIntakeError({
        code: INGEST_INTAKE_ERROR_CODES.ASSET_NOT_FOUND,
        message: `Ingestion asset "${input.assetId}" not found for tenant "${input.tenantId}".`,
      });
    }

    if (!verifyContentAddressedObjectKey(manifest.objectKey, manifest.checksumSha256)) {
      throw new IngestIntakeError({
        code: INGEST_INTAKE_ERROR_CODES.IMMUTABLE_KEY_VIOLATION,
        message: 'Manifest objectKey violates content-addressed SHA-256 invariant.',
      });
    }

    const nowIso = new Date(this.nowEpochSec() * 1000).toISOString();
    if (input.observedSizeBytes !== manifest.fileSizeBytes) {
      throw new IngestIntakeError({
        code: INGEST_INTAKE_ERROR_CODES.FILE_TOO_LARGE,
        message: `Uploaded size ${input.observedSizeBytes} does not match declared size ${manifest.fileSizeBytes}.`,
      });
    }

    if (input.observedChecksumSha256 !== manifest.checksumSha256) {
      throw new IngestIntakeError({
        code: INGEST_INTAKE_ERROR_CODES.INVALID_CHECKSUM,
        message: 'Uploaded object SHA-256 checksum does not match declared manifest checksum.',
      });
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
      await this.store.putItem(toManifestDynamoRecord(quarantined));

      this.emitAudit({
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
    await this.store.putItem(toManifestDynamoRecord(updated));

    this.emitAudit({
      eventType: SECURITY_AUDIT_EVENTS.INGEST_UPLOAD_FINALIZED,
      timestamp: nowIso,
      correlationId: manifest.assetId,
      severity: 'INFO',
      details: { tenantId: manifest.tenantId, assetId: manifest.assetId, status: updated.status },
    });

    return { schemaVersion: INGEST_INTAKE_SCHEMA_VERSION, manifest: updated, verified: true };
  }

  async getManifest(tenantId: string, assetId: string): Promise<IngestManifestRecord | null> {
    const pk = `${INGEST_INTAKE_PARTITION_PREFIX.ASSET}${tenantId.trim()}#${assetId.trim()}`;
    return parseIngestManifestRecord(await this.store.getItem(pk, 'MANIFEST', true));
  }

  private async resolveExistingIdempotency(
    existing: { readonly tenantId: string; readonly assetId: string; readonly requestDigest: string },
    requestDigest: string,
    nowSec: number,
  ): Promise<IngestIntakeSubmitResult> {
    if (existing.requestDigest !== requestDigest) {
      throw new IngestIntakeError({
        code: INGEST_INTAKE_ERROR_CODES.IDEMPOTENCY_CONFLICT,
        message: 'Idempotency key was already used with different upload parameters.',
      });
    }

    const manifest = await this.getManifest(existing.tenantId, existing.assetId);
    if (!manifest) {
      throw new IngestIntakeError({
        code: INGEST_INTAKE_ERROR_CODES.ASSET_NOT_FOUND,
        message: `Manifest missing for idempotent asset "${existing.assetId}".`,
      });
    }

    const uploadGrant = this.presigner.presignPut({
      objectKey: manifest.objectKey,
      contentType: manifest.contentType,
      fileSizeBytes: manifest.fileSizeBytes,
      checksumSha256: manifest.checksumSha256,
      expiresAtEpochSec: nowSec + Math.min(this.policy.presignTtlSec, INGEST_INTAKE_LIMITS.presignTtlSec),
    });

    return { schemaVersion: INGEST_INTAKE_SCHEMA_VERSION, deduplicated: true, manifest, uploadGrant };
  }

  private async ensureManifestRecord(
    input: IngestIntakeSubmitInput,
    assetId: string,
    objectKey: string,
    nowIso: string,
  ): Promise<IngestManifestRecord> {
    const existing = await this.getManifest(input.tenantId, assetId);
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
      schemaVersion: INGEST_INTAKE_SCHEMA_VERSION,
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

    await this.store.putItem(toManifestDynamoRecord(manifest), { ifNotExists: true });
    return manifest;
  }
}
