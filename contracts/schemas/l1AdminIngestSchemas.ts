import {
  MULTIPART_UPLOAD_COMPLETE_STATUSES,
  SCHEDULED_TASK_STATES,
} from '../types/l1AdminIngest.ts';

/** Canonical L1 `AdminIngestStorage` & multipart container OpenAPI 3.1.0 component schemas. */
export const L1_ADMIN_INGEST_SCHEMAS = Object.freeze({
  MultipartUploadInitInput: Object.freeze({
    type: 'object',
    required: Object.freeze(['filename', 'contentType', 'sizeBytes']),
    properties: Object.freeze({
      filename: Object.freeze({ type: 'string', minLength: 1 }),
      contentType: Object.freeze({ type: 'string', minLength: 1 }),
      sizeBytes: Object.freeze({ type: 'integer', minimum: 0 }),
      libraryId: Object.freeze({ type: 'string', minLength: 1 }),
      partSizeBytes: Object.freeze({ type: 'integer', minimum: 1 }),
      checksumSha256: Object.freeze({ type: 'string', minLength: 1 }),
    }),
  }),
  MultipartUploadInitResult: Object.freeze({
    type: 'object',
    required: Object.freeze(['uploadId', 'objectKey', 'partSizeBytes', 'totalParts', 'expiresAt']),
    properties: Object.freeze({
      uploadId: Object.freeze({ type: 'string', minLength: 1 }),
      objectKey: Object.freeze({ type: 'string', minLength: 1 }),
      partSizeBytes: Object.freeze({ type: 'integer', minimum: 1 }),
      totalParts: Object.freeze({ type: 'integer', minimum: 1 }),
      expiresAt: Object.freeze({ type: 'string', format: 'date-time' }),
    }),
  }),
  MultipartPartSignInput: Object.freeze({
    type: 'object',
    required: Object.freeze(['uploadId', 'partNumber']),
    properties: Object.freeze({
      uploadId: Object.freeze({ type: 'string', minLength: 1 }),
      partNumber: Object.freeze({ type: 'integer', minimum: 1 }),
      contentMd5: Object.freeze({ type: 'string', minLength: 1 }),
      contentSha256: Object.freeze({ type: 'string', minLength: 1 }),
    }),
  }),
  MultipartPartSignResult: Object.freeze({
    type: 'object',
    required: Object.freeze(['uploadId', 'partNumber', 'signedUrl', 'expiresAt']),
    properties: Object.freeze({
      uploadId: Object.freeze({ type: 'string', minLength: 1 }),
      partNumber: Object.freeze({ type: 'integer', minimum: 1 }),
      signedUrl: Object.freeze({ type: 'string', format: 'uri' }),
      headers: Object.freeze({ type: 'object', additionalProperties: Object.freeze({ type: 'string' }) }),
      expiresAt: Object.freeze({ type: 'string', format: 'date-time' }),
    }),
  }),
  MultipartCompletedPart: Object.freeze({
    type: 'object',
    required: Object.freeze(['partNumber', 'etag']),
    properties: Object.freeze({
      partNumber: Object.freeze({ type: 'integer', minimum: 1 }),
      etag: Object.freeze({ type: 'string', minLength: 1 }),
    }),
  }),
  MultipartUploadCompleteInput: Object.freeze({
    type: 'object',
    required: Object.freeze(['uploadId', 'parts']),
    properties: Object.freeze({
      uploadId: Object.freeze({ type: 'string', minLength: 1 }),
      parts: Object.freeze({
        type: 'array',
        items: Object.freeze({ $ref: '#/components/schemas/MultipartCompletedPart' }),
      }),
    }),
  }),
  MultipartUploadCompleteResult: Object.freeze({
    type: 'object',
    required: Object.freeze(['uploadId', 'objectKey', 'assetId', 'status']),
    properties: Object.freeze({
      uploadId: Object.freeze({ type: 'string', minLength: 1 }),
      objectKey: Object.freeze({ type: 'string', minLength: 1 }),
      assetId: Object.freeze({ type: 'string', minLength: 1 }),
      status: Object.freeze({ type: 'string', enum: Object.freeze([...MULTIPART_UPLOAD_COMPLETE_STATUSES]) }),
    }),
  }),
  MultipartUploadAbortInput: Object.freeze({
    type: 'object',
    required: Object.freeze(['uploadId']),
    properties: Object.freeze({
      uploadId: Object.freeze({ type: 'string', minLength: 1 }),
      reason: Object.freeze({ type: 'string' }),
    }),
  }),
  MultipartUploadAbortResult: Object.freeze({
    type: 'object',
    required: Object.freeze(['uploadId', 'aborted']),
    properties: Object.freeze({
      uploadId: Object.freeze({ type: 'string', minLength: 1 }),
      aborted: Object.freeze({ type: 'boolean' }),
    }),
  }),
  ScheduledTaskSummary: Object.freeze({
    type: 'object',
    required: Object.freeze(['id', 'name', 'state']),
    properties: Object.freeze({
      id: Object.freeze({ type: 'string', minLength: 1 }),
      name: Object.freeze({ type: 'string', minLength: 1 }),
      state: Object.freeze({ type: 'string', enum: Object.freeze([...SCHEDULED_TASK_STATES]) }),
      lastRunAt: Object.freeze({ type: 'string', format: 'date-time' }),
      nextRunAt: Object.freeze({ type: 'string', format: 'date-time' }),
    }),
  }),
  LibraryScanTriggerResult: Object.freeze({
    type: 'object',
    required: Object.freeze(['libraryId', 'scanId', 'queued']),
    properties: Object.freeze({
      libraryId: Object.freeze({ type: ['string', 'null'] }),
      scanId: Object.freeze({ type: 'string', minLength: 1 }),
      queued: Object.freeze({ type: 'boolean' }),
    }),
  }),
});
