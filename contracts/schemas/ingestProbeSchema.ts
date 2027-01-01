import {
  INGEST_PROBE_DECISIONS,
  INGEST_PROBE_ERROR_CODES,
} from '../types/ingestProbe.ts';
import {
  ID_STRING_PROPERTY,
  INGEST_SCHEMA_ID_BASE,
  ISO_TIMESTAMP_PROPERTY,
  JSON_SCHEMA_DRAFT_2020_12,
  JSON_SCHEMA_TYPES,
  NON_EMPTY_STRING_PROPERTY,
  SCHEMA_VERSION_PROPERTY,
} from './common.ts';
import { INGEST_ERROR_SCHEMA } from './ingestErrorSchema.ts';
import { PROBE_RESULT_SCHEMA } from './probeResultSchema.ts';

/** Draft 2020-12 JSON Schema for `IngestProbeRecord`. */
export const INGEST_PROBE_RECORD_SCHEMA = Object.freeze({
  $schema: JSON_SCHEMA_DRAFT_2020_12,
  $id: `${INGEST_SCHEMA_ID_BASE}/IngestProbeRecord.schema.json`,
  title: 'IngestProbeRecord',
  description: 'Versioned media probe and policy validation record with HDR, loudness, and DLQ state.',
  type: JSON_SCHEMA_TYPES.OBJECT,
  additionalProperties: false,
  required: [
    'schemaVersion',
    'probeId',
    'assetId',
    'tenantId',
    'decision',
    'probeResult',
    'hdr',
    'violations',
    'dlqRouted',
    'probedAt',
  ],
  properties: {
    schemaVersion: SCHEMA_VERSION_PROPERTY,
    probeId: ID_STRING_PROPERTY,
    assetId: ID_STRING_PROPERTY,
    tenantId: ID_STRING_PROPERTY,
    decision: { type: JSON_SCHEMA_TYPES.STRING, enum: Object.values(INGEST_PROBE_DECISIONS) },
    probeResult: PROBE_RESULT_SCHEMA,
    hdr: {
      type: JSON_SCHEMA_TYPES.OBJECT,
      additionalProperties: false,
      required: ['isHdr'],
      properties: {
        isHdr: { type: JSON_SCHEMA_TYPES.BOOLEAN },
        transfer: NON_EMPTY_STRING_PROPERTY,
        primaries: NON_EMPTY_STRING_PROPERTY,
        colorSpace: NON_EMPTY_STRING_PROPERTY,
      },
    },
    loudness: {
      type: JSON_SCHEMA_TYPES.OBJECT,
      additionalProperties: false,
      required: ['integratedLufs'],
      properties: {
        integratedLufs: { type: JSON_SCHEMA_TYPES.NUMBER },
        truePeakDbtp: { type: JSON_SCHEMA_TYPES.NUMBER },
        loudnessRangeLu: { type: JSON_SCHEMA_TYPES.NUMBER, minimum: 0 },
      },
    },
    violations: {
      type: JSON_SCHEMA_TYPES.ARRAY,
      maxItems: 64,
      items: {
        type: JSON_SCHEMA_TYPES.OBJECT,
        additionalProperties: false,
        required: ['code', 'rule', 'message'],
        properties: {
          code: { type: JSON_SCHEMA_TYPES.STRING, enum: Object.values(INGEST_PROBE_ERROR_CODES) },
          rule: NON_EMPTY_STRING_PROPERTY,
          message: NON_EMPTY_STRING_PROPERTY,
          actual: NON_EMPTY_STRING_PROPERTY,
          expected: NON_EMPTY_STRING_PROPERTY,
        },
      },
    },
    dlqRouted: { type: JSON_SCHEMA_TYPES.BOOLEAN },
    ingestError: INGEST_ERROR_SCHEMA,
    probedAt: ISO_TIMESTAMP_PROPERTY,
  },
});
