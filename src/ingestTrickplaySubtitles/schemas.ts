import { INGEST_PROBE_STAGE_REQUIRED_FIELDS } from '#src/constants/ingest';

/** JSON Schema for `TrickplaySubtitlesInput`. */
export const TRICKPLAY_SUBTITLES_INPUT_SCHEMA = Object.freeze({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://openclient.dev/schemas/ingest-trickplay-subtitles-input.v1.json',
  title: 'TrickplaySubtitlesInput',
  type: 'object',
  additionalProperties: false,
  required: INGEST_PROBE_STAGE_REQUIRED_FIELDS,
  properties: {
    tenantId: { type: 'string', minLength: 1 },
    assetId: { type: 'string', minLength: 1 },
    probeResult: { type: 'object' },
    mode: { type: 'string', enum: ['ci', 'prod'] },
    outputPrefixUri: { type: 'string', minLength: 1 },
    trickplay: {
      type: 'object',
      additionalProperties: false,
      properties: {
        intervalSeconds: { type: 'integer', minimum: 1, maximum: 60 },
        tileColumns: { type: 'integer', minimum: 1, maximum: 20 },
        tileRows: { type: 'integer', minimum: 1, maximum: 20 },
        tileWidth: { type: 'integer', minimum: 80, maximum: 640 },
        tileHeight: { type: 'integer', minimum: 45, maximum: 360 },
        outputFormat: { type: 'string', enum: ['bif', 'sprite_vtt', 'both'] },
      },
    },
    subtitles: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['sourceFormat', 'rawContent'],
        properties: {
          trackId: { type: 'string', minLength: 1 },
          sourceIndex: { type: 'integer', minimum: 0 },
          sourceFormat: { type: 'string', enum: ['srt', 'ass', 'ssa', 'webvtt'] },
          language: { type: 'string', minLength: 1 },
          label: { type: 'string', minLength: 1 },
          forced: { type: 'boolean' },
          sdh: { type: 'boolean' },
          rawContent: { type: 'string', minLength: 1 },
        },
      },
    },
    correlationId: { type: 'string', minLength: 1 },
  },
} as const);

/** JSON Schema for `TrickplaySubtitlesAuditRecord`. */
export const TRICKPLAY_SUBTITLES_AUDIT_SCHEMA = Object.freeze({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://openclient.dev/schemas/ingest-trickplay-subtitles-audit.v1.json',
  title: 'TrickplaySubtitlesAuditRecord',
  type: 'object',
  additionalProperties: false,
  required: [
    'schemaVersion',
    'assetId',
    'probeId',
    'mode',
    'outputFormat',
    'trickplayFrameCount',
    'subtitleTrackIds',
    'languageTags',
    'decidedAt',
  ],
  properties: {
    schemaVersion: { type: 'string', const: '1.0.0' },
    assetId: { type: 'string', minLength: 1 },
    probeId: { type: 'string', minLength: 1 },
    mode: { type: 'string', enum: ['ci', 'prod'] },
    outputFormat: { type: 'string', enum: ['bif', 'sprite_vtt', 'both'] },
    trickplayFrameCount: { type: 'integer', minimum: 1 },
    subtitleTrackIds: { type: 'array', items: { type: 'string', minLength: 1 } },
    languageTags: { type: 'array', items: { type: 'string', minLength: 1 } },
    decidedAt: { type: 'string', format: 'date-time' },
  },
} as const);
