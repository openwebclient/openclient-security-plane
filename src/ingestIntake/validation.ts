import {
  INGEST_INTAKE_ERROR_CODES,
  isIngestIntakeSubmitInput,
  isIngestUploadFinalizeInput,
  type IngestIntakeSubmitInput,
  type IngestUploadFinalizeInput,
} from '#contracts/index';
import { sha256Hex } from '#src/crypto/tokenUtils';
import {
  CONTENT_TYPE_MAGIC_PREFIXES,
  INGEST_INTAKE_LIMITS,
  INGEST_INTAKE_POLICY_DEFAULTS,
  type IngestIntakePolicy,
} from './constants.ts';
import { IngestIntakeError } from './IngestIntakeError.ts';

const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/;
const SAFE_ID_REGEX = /^[a-zA-Z0-9._:-]+$/;
const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9._-]+$/;

/** Builds a content-addressed immutable S3 key (`assets/{sha256}/{filename}`). */
export function buildContentAddressedObjectKey(checksumSha256: string, filename: string): string {
  const normalizedHash = checksumSha256.trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(normalizedHash)) {
    throw new IngestIntakeError({
      code: INGEST_INTAKE_ERROR_CODES.INVALID_CHECKSUM,
      message: 'checksumSha256 must be a 64-character lowercase hexadecimal SHA-256 digest.',
    });
  }

  const trimmedName = filename.trim();
  if (
    !trimmedName ||
    trimmedName.length > INGEST_INTAKE_LIMITS.maxFilenameLength ||
    trimmedName.includes('..') ||
    !SAFE_FILENAME_REGEX.test(trimmedName)
  ) {
    throw new IngestIntakeError({
      code: INGEST_INTAKE_ERROR_CODES.INVALID_INPUT,
      message: 'filename must be a safe basename without path separators or traversal segments.',
    });
  }

  return `assets/${normalizedHash}/${trimmedName}`;
}

/** Verifies that an object key matches the immutable `assets/{sha256}/{filename}` invariant. */
export function verifyContentAddressedObjectKey(objectKey: string, checksumSha256: string): boolean {
  const normalizedHash = checksumSha256.trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(normalizedHash)) return false;

  const prefix = `assets/${normalizedHash}/`;
  if (!objectKey.startsWith(prefix)) return false;

  const basename = objectKey.slice(prefix.length);
  return basename.length > 0 && !basename.includes('/') && !basename.includes('..');
}

/** Computes a deterministic asset identifier scoped to tenant and content SHA-256. */
export function computeDeterministicAssetId(tenantId: string, checksumSha256: string): string {
  return `asset-${sha256Hex(`${tenantId.trim()}:${checksumSha256.trim().toLowerCase()}`).slice(0, 24)}`;
}

/** Computes a canonical digest of submit parameters to detect idempotency key payload conflicts. */
export function computeSubmitRequestDigest(input: IngestIntakeSubmitInput): string {
  const canonical = JSON.stringify({
    tenantId: input.tenantId,
    filename: input.filename,
    contentType: input.contentType,
    fileSizeBytes: input.fileSizeBytes,
    checksumSha256: input.checksumSha256,
  });

  return sha256Hex(canonical);
}

/** Validates magic-byte hex prefix against expected signatures for binary media types. */
export function validateMagicBytesForContentType(
  contentType: string,
  magicBytesHex: string | undefined,
): boolean {
  if (magicBytesHex === undefined) return true;

  const normalizedType = contentType.trim().toLowerCase();
  const expectedPrefixes = CONTENT_TYPE_MAGIC_PREFIXES[normalizedType];
  if (!expectedPrefixes) return true;

  const normalizedHex = magicBytesHex.trim().toLowerCase();
  if (!/^[a-f0-9]+$/.test(normalizedHex)) return false;

  return expectedPrefixes.some((prefix) => normalizedHex.startsWith(prefix));
}

/** Validates and normalizes an ingestion submit request against policy constraints. */
export function validateIngestSubmitInput(
  raw: unknown,
  policy: IngestIntakePolicy = INGEST_INTAKE_POLICY_DEFAULTS,
): IngestIntakeSubmitInput {
  if (!isIngestIntakeSubmitInput(raw)) {
    throw new IngestIntakeError({
      code: INGEST_INTAKE_ERROR_CODES.INVALID_INPUT,
      message: 'Ingestion submit payload is missing required fields or has invalid types.',
    });
  }

  const tenantId = raw.tenantId.trim();
  const idempotencyKey = raw.idempotencyKey.trim();
  const filename = raw.filename.trim();
  const contentType = raw.contentType.trim().toLowerCase();
  const checksumSha256 = raw.checksumSha256.trim().toLowerCase();

  if (!SAFE_ID_REGEX.test(tenantId) || tenantId.length > INGEST_INTAKE_LIMITS.maxTenantIdLength) {
    throw new IngestIntakeError({
      code: INGEST_INTAKE_ERROR_CODES.INVALID_INPUT,
      message: 'tenantId must match [a-zA-Z0-9._:-] and be <= 64 characters.',
    });
  }

  if (!SAFE_ID_REGEX.test(idempotencyKey) || idempotencyKey.length > INGEST_INTAKE_LIMITS.maxIdempotencyKeyLength) {
    throw new IngestIntakeError({
      code: INGEST_INTAKE_ERROR_CODES.INVALID_INPUT,
      message: 'idempotencyKey must match [a-zA-Z0-9._:-] and be <= 128 characters.',
    });
  }

  if (!policy.allowedContentTypes.includes(contentType)) {
    throw new IngestIntakeError({
      code: INGEST_INTAKE_ERROR_CODES.UNSUPPORTED_CONTENT_TYPE,
      message: `Unsupported contentType "${contentType}".`,
    });
  }

  if (raw.fileSizeBytes < INGEST_INTAKE_LIMITS.minFileSizeBytes || raw.fileSizeBytes > policy.maxFileSizeBytes) {
    throw new IngestIntakeError({
      code: INGEST_INTAKE_ERROR_CODES.FILE_TOO_LARGE,
      message: `fileSizeBytes must be between ${INGEST_INTAKE_LIMITS.minFileSizeBytes} and ${policy.maxFileSizeBytes}.`,
    });
  }

  buildContentAddressedObjectKey(checksumSha256, filename);

  return {
    tenantId,
    idempotencyKey,
    filename,
    contentType,
    fileSizeBytes: raw.fileSizeBytes,
    checksumSha256,
    ...(raw.title !== undefined ? { title: raw.title.trim() } : {}),
    ...(raw.tags !== undefined ? { tags: raw.tags.map((t) => t.trim()) } : {}),
    ...(raw.correlationId !== undefined ? { correlationId: raw.correlationId.trim() } : {}),
  };
}

/** Validates and normalizes an ingestion upload finalization payload. */
export function validateIngestFinalizeInput(raw: unknown): IngestUploadFinalizeInput {
  if (!isIngestUploadFinalizeInput(raw)) {
    throw new IngestIntakeError({
      code: INGEST_INTAKE_ERROR_CODES.INVALID_INPUT,
      message: 'Ingestion finalize payload is missing required fields or has invalid types.',
    });
  }

  const observedChecksumSha256 = raw.observedChecksumSha256.trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(observedChecksumSha256)) {
    throw new IngestIntakeError({
      code: INGEST_INTAKE_ERROR_CODES.INVALID_CHECKSUM,
      message: 'observedChecksumSha256 must be a 64-character lowercase hexadecimal SHA-256 digest.',
    });
  }

  return {
    tenantId: raw.tenantId.trim(),
    assetId: raw.assetId.trim(),
    observedSizeBytes: raw.observedSizeBytes,
    observedChecksumSha256,
    malwareScanStatus: raw.malwareScanStatus,
    ...(raw.magicBytesHex !== undefined ? { magicBytesHex: raw.magicBytesHex.trim().toLowerCase() } : {}),
  };
}
