/** Schema version for ingestion intake manifests and submit/finalize contracts. */
export const INGEST_INTAKE_SCHEMA_VERSION = '1.0.0' as const;

/** Canonical frozen error codes for ingestion intake validation, idempotency, and upload checks. */
export const INGEST_INTAKE_ERROR_CODES = Object.freeze({
  INVALID_INPUT: 'INGEST_INTAKE_INVALID_INPUT',
  UNSUPPORTED_CONTENT_TYPE: 'INGEST_INTAKE_UNSUPPORTED_CONTENT_TYPE',
  FILE_TOO_LARGE: 'INGEST_INTAKE_FILE_TOO_LARGE',
  INVALID_CHECKSUM: 'INGEST_INTAKE_INVALID_CHECKSUM',
  IDEMPOTENCY_CONFLICT: 'INGEST_INTAKE_IDEMPOTENCY_CONFLICT',
  MALWARE_OR_TYPE_REJECTED: 'INGEST_INTAKE_MALWARE_OR_TYPE_REJECTED',
  PRESIGN_EXPIRED: 'INGEST_INTAKE_PRESIGN_EXPIRED',
  ASSET_NOT_FOUND: 'INGEST_INTAKE_ASSET_NOT_FOUND',
  IMMUTABLE_KEY_VIOLATION: 'INGEST_INTAKE_IMMUTABLE_KEY_VIOLATION',
} as const);

/** Union of canonical ingestion intake error codes. */
export type IngestIntakeErrorCode =
  (typeof INGEST_INTAKE_ERROR_CODES)[keyof typeof INGEST_INTAKE_ERROR_CODES];

/** Canonical lifecycle statuses for an ingestion intake manifest record. */
export const INGEST_INTAKE_STATUSES = Object.freeze({
  PENDING_UPLOAD: 'pending_upload',
  VALIDATED: 'validated',
  QUARANTINED: 'quarantined',
  READY: 'ready',
} as const);

/** Lifecycle status of an ingested asset manifest. */
export type IngestIntakeStatus =
  (typeof INGEST_INTAKE_STATUSES)[keyof typeof INGEST_INTAKE_STATUSES];

/** Canonical malware scan outcomes evaluated during upload finalization. */
export const INGEST_MALWARE_SCAN_STATUSES = Object.freeze({
  CLEAN: 'clean',
  INFECTED: 'infected',
  PENDING: 'pending',
  ERROR: 'error',
} as const);

/** Malware scan outcome for an uploaded ingestion object. */
export type IngestMalwareScanStatus =
  (typeof INGEST_MALWARE_SCAN_STATUSES)[keyof typeof INGEST_MALWARE_SCAN_STATUSES];

/** Input payload for requesting an idempotent presigned ingestion upload. */
export interface IngestIntakeSubmitInput {
  readonly tenantId: string;
  readonly idempotencyKey: string;
  readonly filename: string;
  readonly contentType: string;
  readonly fileSizeBytes: number;
  readonly checksumSha256: string;
  readonly title?: string;
  readonly tags?: readonly string[];
  readonly correlationId?: string;
}

/** Constrained presigned upload grant pointing to a content-addressed S3 key. */
export interface PresignedUploadGrant {
  readonly uploadUrl: string;
  readonly method: 'PUT';
  readonly objectKey: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly expiresAt: string;
}

/** Persisted ingestion manifest record keyed by tenant and content-addressed asset ID. */
export interface IngestManifestRecord {
  readonly schemaVersion: string;
  readonly assetId: string;
  readonly tenantId: string;
  readonly idempotencyKey: string;
  readonly objectKey: string;
  readonly filename: string;
  readonly contentType: string;
  readonly fileSizeBytes: number;
  readonly checksumSha256: string;
  readonly status: IngestIntakeStatus;
  readonly malwareScanStatus: IngestMalwareScanStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly title?: string;
  readonly tags?: readonly string[];
}

/** Response returned by `IngestIntakeService.submitUpload` and `POST /v1/ingest/intake`. */
export interface IngestIntakeSubmitResult {
  readonly schemaVersion: string;
  readonly deduplicated: boolean;
  readonly manifest: IngestManifestRecord;
  readonly uploadGrant: PresignedUploadGrant;
}

/** Input payload to verify checksum, magic-bytes type, and malware scan status after upload. */
export interface IngestUploadFinalizeInput {
  readonly tenantId: string;
  readonly assetId: string;
  readonly observedSizeBytes: number;
  readonly observedChecksumSha256: string;
  readonly malwareScanStatus: IngestMalwareScanStatus;
  readonly magicBytesHex?: string;
}

/** Response returned after upload verification and manifest state transition. */
export interface IngestUploadFinalizeResult {
  readonly schemaVersion: string;
  readonly manifest: IngestManifestRecord;
  readonly verified: boolean;
}
