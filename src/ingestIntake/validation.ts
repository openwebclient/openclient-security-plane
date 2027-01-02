import { SHA256_HEX_PATTERN } from '#src/constants/index';
import {
  INGEST_INTAKE_ERROR_CODES,
  isIngestIntakeSubmitInput,
  isIngestUploadFinalizeInput,
  type IngestIntakeSubmitInput,
  type IngestUploadFinalizeInput,
} from '#contracts/index';
import {
  INGEST_INTAKE_LIMITS,
  INGEST_INTAKE_POLICY_DEFAULTS,
  type IngestIntakePolicy,
} from './constants.ts';
import { IngestIntakeError } from './IngestIntakeError.ts';
import { buildContentAddressedObjectKey } from './keyAndDigest.ts';

const SAFE_ID_REGEX = /^[a-zA-Z0-9._:-]+$/;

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
  if (!SHA256_HEX_PATTERN.test(observedChecksumSha256)) {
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
