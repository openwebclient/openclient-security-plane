import {
  INGEST_INTAKE_ERROR_CODES,
  INGEST_INTAKE_STATUSES,
  INGEST_MALWARE_SCAN_STATUSES,
  type IngestIntakeErrorCode,
  type IngestIntakeStatus,
  type IngestIntakeSubmitInput,
  type IngestManifestRecord,
  type IngestMalwareScanStatus,
  type IngestUploadFinalizeInput,
} from './ingestIntake.ts';

const ERROR_CODE_SET: ReadonlySet<string> = new Set(Object.values(INGEST_INTAKE_ERROR_CODES));
const STATUS_SET: ReadonlySet<string> = new Set(Object.values(INGEST_INTAKE_STATUSES));
const MALWARE_STATUS_SET: ReadonlySet<string> = new Set(Object.values(INGEST_MALWARE_SCAN_STATUSES));

const isRecord = (value: unknown): value is object =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

/** Runtime type guard for `IngestIntakeErrorCode`. */
export const isIngestIntakeErrorCode = (value: unknown): value is IngestIntakeErrorCode =>
  typeof value === 'string' && ERROR_CODE_SET.has(value);

/** Runtime type guard for `IngestIntakeStatus`. */
export const isIngestIntakeStatus = (value: unknown): value is IngestIntakeStatus =>
  typeof value === 'string' && STATUS_SET.has(value);

/** Runtime type guard for `IngestMalwareScanStatus`. */
export const isIngestMalwareScanStatus = (value: unknown): value is IngestMalwareScanStatus =>
  typeof value === 'string' && MALWARE_STATUS_SET.has(value);

/** Runtime type guard verifying structural shape of `IngestIntakeSubmitInput`. */
export const isIngestIntakeSubmitInput = (value: unknown): value is IngestIntakeSubmitInput => {
  if (!isRecord(value)) return false;

  const size = Reflect.get(value, 'fileSizeBytes');
  const tags = Reflect.get(value, 'tags');
  const validTags =
    tags === undefined ||
    (Array.isArray(tags) && tags.every((tag) => isNonEmptyString(tag)));

  return (
    isNonEmptyString(Reflect.get(value, 'tenantId')) &&
    isNonEmptyString(Reflect.get(value, 'idempotencyKey')) &&
    isNonEmptyString(Reflect.get(value, 'filename')) &&
    isNonEmptyString(Reflect.get(value, 'contentType')) &&
    typeof size === 'number' &&
    Number.isInteger(size) &&
    size >= 0 &&
    isNonEmptyString(Reflect.get(value, 'checksumSha256')) &&
    validTags
  );
};

/** Runtime type guard verifying structural shape of `IngestUploadFinalizeInput`. */
export const isIngestUploadFinalizeInput = (value: unknown): value is IngestUploadFinalizeInput => {
  if (!isRecord(value)) return false;

  const size = Reflect.get(value, 'observedSizeBytes');
  const magic = Reflect.get(value, 'magicBytesHex');
  const validMagic = magic === undefined || typeof magic === 'string';

  return (
    isNonEmptyString(Reflect.get(value, 'tenantId')) &&
    isNonEmptyString(Reflect.get(value, 'assetId')) &&
    typeof size === 'number' &&
    Number.isInteger(size) &&
    size >= 0 &&
    isNonEmptyString(Reflect.get(value, 'observedChecksumSha256')) &&
    isIngestMalwareScanStatus(Reflect.get(value, 'malwareScanStatus')) &&
    validMagic
  );
};

/** Runtime type guard verifying structural shape of `IngestManifestRecord`. */
export const isIngestManifestRecord = (value: unknown): value is IngestManifestRecord => {
  if (!isRecord(value)) return false;

  const size = Reflect.get(value, 'fileSizeBytes');
  return (
    isNonEmptyString(Reflect.get(value, 'schemaVersion')) &&
    isNonEmptyString(Reflect.get(value, 'assetId')) &&
    isNonEmptyString(Reflect.get(value, 'tenantId')) &&
    isNonEmptyString(Reflect.get(value, 'idempotencyKey')) &&
    isNonEmptyString(Reflect.get(value, 'objectKey')) &&
    isNonEmptyString(Reflect.get(value, 'filename')) &&
    isNonEmptyString(Reflect.get(value, 'contentType')) &&
    typeof size === 'number' &&
    Number.isInteger(size) &&
    size > 0 &&
    isNonEmptyString(Reflect.get(value, 'checksumSha256')) &&
    isIngestIntakeStatus(Reflect.get(value, 'status')) &&
    isIngestMalwareScanStatus(Reflect.get(value, 'malwareScanStatus')) &&
    isNonEmptyString(Reflect.get(value, 'createdAt')) &&
    isNonEmptyString(Reflect.get(value, 'updatedAt'))
  );
};
