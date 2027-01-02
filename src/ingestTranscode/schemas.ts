import {
  DRM_SYSTEM_LIST,
  JSON_SCHEMA_TYPES,
  PACKAGING_FORMAT_LIST,
} from '#contracts/index';
import { INGEST_PROBE_STAGE_REQUIRED_FIELDS } from '#src/constants/ingest';

/** JSON Schema for `TranscodeFanoutInput`. */
export const TRANSCODE_FANOUT_INPUT_SCHEMA = Object.freeze({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://openclient.dev/schemas/ingest-transcode-fanout-input.v1.json',
  title: 'TranscodeFanoutInput',
  type: 'object',
  additionalProperties: false,
  required: INGEST_PROBE_STAGE_REQUIRED_FIELDS,
  properties: {
    tenantId: { type: 'string', minLength: 1 },
    assetId: { type: 'string', minLength: 1 },
    probeResult: { type: 'object' },
    mode: { type: 'string', enum: ['ci', 'prod'] },
    packagingFormat: { type: JSON_SCHEMA_TYPES.STRING, enum: PACKAGING_FORMAT_LIST },
    complexityTier: { type: 'string', enum: ['low', 'medium', 'high'] },
    complexityScore: { type: 'number', minimum: 0.1, maximum: 2.0 },
    isHdr: { type: 'boolean' },
    segmentDurationSeconds: { type: 'integer', minimum: 2, maximum: 10 },
    outputPrefixUri: { type: 'string', minLength: 1 },
    priority: { type: 'integer', minimum: 1, maximum: 100 },
    subtitleTargetFormat: { type: 'string', enum: ['webvtt', 'ttml'] },
    drm: {
      type: 'object',
      additionalProperties: false,
      properties: {
        mode: { type: 'string', enum: ['ci', 'prod'] },
        encryptionRequired: { type: 'boolean' },
        systems: {
          type: 'array',
          items: { type: JSON_SCHEMA_TYPES.STRING, enum: DRM_SYSTEM_LIST },
        },
        keyId: { type: 'string', minLength: 1 },
        keyRotationIntervalSeconds: { type: 'integer', minimum: 60 },
      },
    },
    correlationId: { type: 'string', minLength: 1 },
  },
} as const);

/** JSON Schema for `TranscodeAuditDecision`. */
export const TRANSCODE_AUDIT_DECISION_SCHEMA = Object.freeze({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://openclient.dev/schemas/ingest-transcode-audit-decision.v1.json',
  title: 'TranscodeAuditDecision',
  type: 'object',
  additionalProperties: false,
  required: [
    'schemaVersion',
    'assetId',
    'probeId',
    'complexityTier',
    'complexityMultiplier',
    'selectedRungIds',
    'skippedRungIds',
    'audioTrackIds',
    'subtitleTrackIds',
    'drmSystems',
    'decidedAt',
  ],
  properties: {
    schemaVersion: { type: 'string', const: '1.0.0' },
    assetId: { type: 'string', minLength: 1 },
    probeId: { type: 'string', minLength: 1 },
    complexityTier: { type: 'string', enum: ['low', 'medium', 'high'] },
    complexityMultiplier: { type: 'number', minimum: 0.1, maximum: 2.0 },
    selectedRungIds: { type: 'array', items: { type: 'string', minLength: 1 } },
    skippedRungIds: { type: 'array', items: { type: 'string', minLength: 1 } },
    audioTrackIds: { type: 'array', items: { type: 'string', minLength: 1 } },
    subtitleTrackIds: { type: 'array', items: { type: 'string', minLength: 1 } },
    drmSystems: {
      type: 'array',
      items: { type: JSON_SCHEMA_TYPES.STRING, enum: DRM_SYSTEM_LIST },
    },
    decidedAt: { type: 'string', format: 'date-time' },
  },
} as const);
