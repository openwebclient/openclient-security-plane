import {
  isIngestManifestRecord,
  type IngestManifestRecord,
} from '#contracts/index';
import type { DynamoRecord } from '#src/storage/dynamoClient';

/** Stored DynamoDB idempotency binding between `(tenantId, idempotencyKey)` and `assetId`. */
export interface IngestIdempotencyRecord {
  readonly tenantId: string;
  readonly idempotencyKey: string;
  readonly assetId: string;
  readonly requestDigest: string;
  readonly createdAt: string;
}

/** Parses an `IngestIdempotencyRecord` from a DynamoDB item without unsafe type assertions. */
export function parseIngestIdempotencyRecord(
  record: DynamoRecord | null,
): IngestIdempotencyRecord | null {
  if (!record) return null;

  const tenantId = record['tenantId'];
  const idempotencyKey = record['idempotencyKey'];
  const assetId = record['assetId'];
  const requestDigest = record['requestDigest'];
  const createdAt = record['createdAt'];

  if (
    typeof tenantId !== 'string' ||
    typeof idempotencyKey !== 'string' ||
    typeof assetId !== 'string' ||
    typeof requestDigest !== 'string' ||
    typeof createdAt !== 'string'
  ) {
    return null;
  }

  return { tenantId, idempotencyKey, assetId, requestDigest, createdAt };
}

/** Parses an `IngestManifestRecord` from a DynamoDB item using structural validation. */
export function parseIngestManifestRecord(record: DynamoRecord | null): IngestManifestRecord | null {
  if (!record) return null;

  const candidate: Record<string, unknown> = { ...record };
  delete candidate['pk'];
  delete candidate['sk'];
  delete candidate['ttl'];

  return isIngestManifestRecord(candidate) ? candidate : null;
}

/** Serializes an `IngestManifestRecord` into a DynamoDB single-table item. */
export function toManifestDynamoRecord(manifest: IngestManifestRecord): DynamoRecord {
  return {
    pk: `INGEST_ASSET#${manifest.tenantId}#${manifest.assetId}`,
    sk: 'MANIFEST',
    ...manifest,
  };
}
