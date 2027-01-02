import {
  INGEST_INTAKE_ERROR_CODES,
  INGEST_INTAKE_SCHEMA_VERSION,
  type IngestIntakeSubmitResult,
  type IngestManifestRecord,
  type IngestUploadFinalizeResult,
} from '#contracts/index';
import { SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import { MS_PER_SECOND } from '#src/constants/time';
import {
  buildContentAddressedObjectKey,
  computeDeterministicAssetId,
  computeSubmitRequestDigest,
  createDeterministicPresigner,
  INGEST_INTAKE_PARTITION_PREFIX,
  INGEST_INTAKE_POLICY_DEFAULTS,
  IngestIntakeError,
  type IngestIntakePolicy,
  type UploadPresignerPort,
  validateIngestFinalizeInput,
  validateIngestSubmitInput,
} from '#src/ingestIntake/index';
import { ConditionalWriteConflictError } from '#src/ports/storagePort';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { SecurityAuditRecord } from '#src/types/event';
import { resolveExistingIdempotency } from './ingestIntakeIdempotency.ts';
import {
  ensureIngestManifestRecord,
  loadIngestManifest,
  verifyAndFinalizeIngestManifest,
} from './ingestIntakeMutations.ts';
import { parseIngestIdempotencyRecord } from './ingestIntakeParsers.ts';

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
    const nowIso = new Date(nowSec * MS_PER_SECOND).toISOString();
    const requestDigest = computeSubmitRequestDigest(input);
    const idemPk = `${INGEST_INTAKE_PARTITION_PREFIX.IDEMPOTENCY}${input.tenantId}#${input.idempotencyKey}`;

    const existingIdem = parseIngestIdempotencyRecord(await this.store.getItem(idemPk, 'IDEMPOTENCY', true));
    if (existingIdem) {
      return resolveExistingIdempotency(this.store, this.presigner, this.policy, existingIdem, requestDigest, nowSec);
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
        if (raced) {
          return resolveExistingIdempotency(this.store, this.presigner, this.policy, raced, requestDigest, nowSec);
        }
      }
      throw err;
    }

    const manifest = await ensureIngestManifestRecord(
      this.store,
      input,
      assetId,
      objectKey,
      nowIso,
      INGEST_INTAKE_SCHEMA_VERSION,
    );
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

    const nowIso = new Date(this.nowEpochSec() * MS_PER_SECOND).toISOString();
    const updated = await verifyAndFinalizeIngestManifest(this.store, manifest, input, nowIso, this.emitAudit);

    return { schemaVersion: INGEST_INTAKE_SCHEMA_VERSION, manifest: updated, verified: true };
  }

  getManifest(tenantId: string, assetId: string): Promise<IngestManifestRecord | null> {
    return loadIngestManifest(this.store, tenantId, assetId);
  }
}
