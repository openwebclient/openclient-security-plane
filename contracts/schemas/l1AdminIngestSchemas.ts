import {
  MULTIPART_UPLOAD_COMPLETE_STATUSES,
  SCHEDULED_TASK_STATES,
} from '../types/l1AdminIngest.ts';
import { JSON_SCHEMA_TYPES } from './common.ts';

/** Canonical L1 `AdminIngestStorage` & multipart container OpenAPI 3.1.0 component schemas. */
export const L1_ADMIN_INGEST_SCHEMAS = Object.freeze({
  MultipartUploadInitInput: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    required: Object.freeze(['filename', 'contentType', 'sizeBytes']),
    properties: Object.freeze({
      filename: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      contentType: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      sizeBytes: Object.freeze({ type: JSON_SCHEMA_TYPES.INTEGER, minimum: 0 }),
      libraryId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      partSizeBytes: Object.freeze({ type: JSON_SCHEMA_TYPES.INTEGER, minimum: 1 }),
      checksumSha256: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
    }),
  }),
  MultipartUploadInitResult: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    required: Object.freeze(['uploadId', 'objectKey', 'partSizeBytes', 'totalParts', 'expiresAt']),
    properties: Object.freeze({
      uploadId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      objectKey: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      partSizeBytes: Object.freeze({ type: JSON_SCHEMA_TYPES.INTEGER, minimum: 1 }),
      totalParts: Object.freeze({ type: JSON_SCHEMA_TYPES.INTEGER, minimum: 1 }),
      expiresAt: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, format: 'date-time' }),
    }),
  }),
  MultipartPartSignInput: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    required: Object.freeze(['uploadId', 'partNumber']),
    properties: Object.freeze({
      uploadId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      partNumber: Object.freeze({ type: JSON_SCHEMA_TYPES.INTEGER, minimum: 1 }),
      contentMd5: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      contentSha256: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
    }),
  }),
  MultipartPartSignResult: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    required: Object.freeze(['uploadId', 'partNumber', 'signedUrl', 'expiresAt']),
    properties: Object.freeze({
      uploadId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      partNumber: Object.freeze({ type: JSON_SCHEMA_TYPES.INTEGER, minimum: 1 }),
      signedUrl: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, format: 'uri' }),
      headers: Object.freeze({ type: JSON_SCHEMA_TYPES.OBJECT, additionalProperties: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING }) }),
      expiresAt: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, format: 'date-time' }),
    }),
  }),
  MultipartCompletedPart: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    required: Object.freeze(['partNumber', 'etag']),
    properties: Object.freeze({
      partNumber: Object.freeze({ type: JSON_SCHEMA_TYPES.INTEGER, minimum: 1 }),
      etag: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
    }),
  }),
  MultipartUploadCompleteInput: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    required: Object.freeze(['uploadId', 'parts']),
    properties: Object.freeze({
      uploadId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      parts: Object.freeze({
        type: JSON_SCHEMA_TYPES.ARRAY,
        items: Object.freeze({ $ref: '#/components/schemas/MultipartCompletedPart' }),
      }),
    }),
  }),
  MultipartUploadCompleteResult: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    required: Object.freeze(['uploadId', 'objectKey', 'assetId', 'status']),
    properties: Object.freeze({
      uploadId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      objectKey: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      assetId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      status: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, enum: Object.freeze([...MULTIPART_UPLOAD_COMPLETE_STATUSES]) }),
    }),
  }),
  MultipartUploadAbortInput: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    required: Object.freeze(['uploadId']),
    properties: Object.freeze({
      uploadId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      reason: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING }),
    }),
  }),
  MultipartUploadAbortResult: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    required: Object.freeze(['uploadId', 'aborted']),
    properties: Object.freeze({
      uploadId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      aborted: Object.freeze({ type: JSON_SCHEMA_TYPES.BOOLEAN }),
    }),
  }),
  ScheduledTaskSummary: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    required: Object.freeze(['id', 'name', 'state']),
    properties: Object.freeze({
      id: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      name: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      state: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, enum: Object.freeze([...SCHEDULED_TASK_STATES]) }),
      lastRunAt: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, format: 'date-time' }),
      nextRunAt: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, format: 'date-time' }),
    }),
  }),
  LibraryScanTriggerResult: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    required: Object.freeze(['libraryId', 'scanId', 'queued']),
    properties: Object.freeze({
      libraryId: Object.freeze({ type: [JSON_SCHEMA_TYPES.STRING, JSON_SCHEMA_TYPES.NULL] }),
      scanId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      queued: Object.freeze({ type: JSON_SCHEMA_TYPES.BOOLEAN }),
    }),
  }),
});
