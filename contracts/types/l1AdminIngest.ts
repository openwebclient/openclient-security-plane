/** L1 capability identifier for multipart media ingest, scheduled tasks, and library scans. */
export const ADMIN_INGEST_CAPABILITY = 'adminIngest' as const;

/** Canonical completion statuses for `MultipartUploadCompleteResult`. */
export const MULTIPART_UPLOAD_COMPLETE_STATUSES = ['completed', 'processing'] as const;

/** Completion status of a finalized multipart upload. */
export type MultipartUploadCompleteStatus = (typeof MULTIPART_UPLOAD_COMPLETE_STATUSES)[number];

/** Canonical execution states for `ScheduledTaskSummary`. */
export const SCHEDULED_TASK_STATES = ['idle', 'running', 'completed', 'failed'] as const;

/** Execution state of a scheduled admin ingest task. */
export type ScheduledTaskState = (typeof SCHEDULED_TASK_STATES)[number];

/** Input payload for initiating a multipart container upload (`openclient-security-plane#64`). */
export interface MultipartUploadInitInput {
  readonly filename: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly libraryId?: string;
  readonly partSizeBytes?: number;
  readonly checksumSha256?: string;
}

/** Multipart upload session metadata returned by `initMultipartUpload`. */
export interface MultipartUploadInitResult {
  readonly uploadId: string;
  readonly objectKey: string;
  readonly partSizeBytes: number;
  readonly totalParts: number;
  readonly expiresAt: string;
}

/** Input payload for presigning a single multipart upload chunk. */
export interface MultipartPartSignInput {
  readonly uploadId: string;
  readonly partNumber: number;
  readonly contentMd5?: string;
  readonly contentSha256?: string;
}

/** Presigned upload URL and required headers for one multipart chunk. */
export interface MultipartPartSignResult {
  readonly uploadId: string;
  readonly partNumber: number;
  readonly signedUrl: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly expiresAt: string;
}

/** ETag confirmation pair for one uploaded multipart chunk. */
export interface MultipartCompletedPart {
  readonly partNumber: number;
  readonly etag: string;
}

/** Input payload to finalize a multipart upload once all parts are uploaded. */
export interface MultipartUploadCompleteInput {
  readonly uploadId: string;
  readonly parts: ReadonlyArray<MultipartCompletedPart>;
}

/** Completion response referencing the ingested media asset identifier. */
export interface MultipartUploadCompleteResult {
  readonly uploadId: string;
  readonly objectKey: string;
  readonly assetId: string;
  readonly status: MultipartUploadCompleteStatus;
}

/** Input payload to abort an in-progress multipart upload and reclaim storage. */
export interface MultipartUploadAbortInput {
  readonly uploadId: string;
  readonly reason?: string;
}

/** Result returned after aborting a multipart upload session. */
export interface MultipartUploadAbortResult {
  readonly uploadId: string;
  readonly aborted: boolean;
}

/** Background maintenance task descriptor exposed to admin consoles. */
export interface ScheduledTaskSummary {
  readonly id: string;
  readonly name: string;
  readonly state: ScheduledTaskState;
  readonly lastRunAt?: string;
  readonly nextRunAt?: string;
}

/** Result returned after queueing a full or library-scoped metadata scan. */
export interface LibraryScanTriggerResult {
  readonly libraryId: string | null;
  readonly scanId: string;
  readonly queued: boolean;
}

const isRecord = (value: unknown): value is object =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));

/** Runtime type guard for `MultipartUploadCompleteStatus`. */
export const isMultipartUploadCompleteStatus = (value: unknown): value is MultipartUploadCompleteStatus =>
  typeof value === 'string' &&
  (MULTIPART_UPLOAD_COMPLETE_STATUSES as ReadonlyArray<string>).includes(value);

/** Runtime type guard for `ScheduledTaskState`. */
export const isScheduledTaskState = (value: unknown): value is ScheduledTaskState =>
  typeof value === 'string' && (SCHEDULED_TASK_STATES as ReadonlyArray<string>).includes(value);

/** Runtime type guard verifying whether `value` matches `MultipartUploadInitInput`. */
export const isMultipartUploadInitInput = (value: unknown): value is MultipartUploadInitInput => {
  if (!isRecord(value)) return false;

  const filename = Reflect.get(value, 'filename');
  const contentType = Reflect.get(value, 'contentType');
  const sizeBytes = Reflect.get(value, 'sizeBytes');

  return (
    typeof filename === 'string' &&
    filename.length > 0 &&
    typeof contentType === 'string' &&
    contentType.length > 0 &&
    typeof sizeBytes === 'number' &&
    Number.isFinite(sizeBytes) &&
    sizeBytes >= 0
  );
};

/** Runtime type guard verifying whether `value` matches `MultipartUploadCompleteInput`. */
export const isMultipartUploadCompleteInput = (value: unknown): value is MultipartUploadCompleteInput => {
  if (!isRecord(value)) return false;

  const uploadId = Reflect.get(value, 'uploadId');
  const parts = Reflect.get(value, 'parts');
  if (typeof uploadId !== 'string' || !uploadId || !Array.isArray(parts)) return false;

  return parts.every(
    (part) =>
      isRecord(part) &&
      typeof Reflect.get(part, 'partNumber') === 'number' &&
      Number.isInteger(Reflect.get(part, 'partNumber')) &&
      typeof Reflect.get(part, 'etag') === 'string' &&
      String(Reflect.get(part, 'etag')).length > 0,
  );
};

/** Runtime type guard verifying whether `value` matches `MultipartUploadAbortInput`. */
export const isMultipartUploadAbortInput = (value: unknown): value is MultipartUploadAbortInput => {
  if (!isRecord(value)) return false;
  const uploadId = Reflect.get(value, 'uploadId');
  const reason = Reflect.get(value, 'reason');
  return (
    typeof uploadId === 'string' &&
    uploadId.length > 0 &&
    (reason === undefined || typeof reason === 'string')
  );
};
