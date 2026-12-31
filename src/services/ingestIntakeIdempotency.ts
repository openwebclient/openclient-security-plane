import {
  INGEST_INTAKE_ERROR_CODES,
  INGEST_INTAKE_SCHEMA_VERSION,
  type IngestIntakeSubmitResult,
} from '#contracts/index';
import {
  INGEST_INTAKE_LIMITS,
  IngestIntakeError,
  type IngestIntakePolicy,
  type UploadPresignerPort,
} from '#src/ingestIntake/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import { loadIngestManifest } from './ingestIntakeMutations.ts';

/** Resolves an existing idempotency record, rejecting conflicting payloads with 409. */
export async function resolveExistingIdempotency(
  store: DynamoDocumentStore,
  presigner: UploadPresignerPort,
  policy: IngestIntakePolicy,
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

  const manifest = await loadIngestManifest(store, existing.tenantId, existing.assetId);
  if (!manifest) {
    throw new IngestIntakeError({
      code: INGEST_INTAKE_ERROR_CODES.ASSET_NOT_FOUND,
      message: `Manifest missing for idempotent asset "${existing.assetId}".`,
    });
  }

  const uploadGrant = presigner.presignPut({
    objectKey: manifest.objectKey,
    contentType: manifest.contentType,
    fileSizeBytes: manifest.fileSizeBytes,
    checksumSha256: manifest.checksumSha256,
    expiresAtEpochSec: nowSec + Math.min(policy.presignTtlSec, INGEST_INTAKE_LIMITS.presignTtlSec),
  });

  return { schemaVersion: INGEST_INTAKE_SCHEMA_VERSION, deduplicated: true, manifest, uploadGrant };
}
