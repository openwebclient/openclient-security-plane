import { SHA256_HEX_PATTERN } from '#src/constants/index';
import {
  INGEST_INTAKE_ERROR_CODES,
  type IngestIntakeSubmitInput,
} from '#contracts/index';
import { sha256Hex } from '#src/crypto/tokenUtils';
import { CONTENT_TYPE_MAGIC_PREFIXES, INGEST_INTAKE_LIMITS } from './constants.ts';
import { IngestIntakeError } from './IngestIntakeError.ts';

const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9._-]+$/;

/** Builds a content-addressed immutable S3 key (`assets/{sha256}/{filename}`). */
export function buildContentAddressedObjectKey(checksumSha256: string, filename: string): string {
  const normalizedHash = checksumSha256.trim().toLowerCase();
  if (!SHA256_HEX_PATTERN.test(normalizedHash)) {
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
  if (!SHA256_HEX_PATTERN.test(normalizedHash)) return false;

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
