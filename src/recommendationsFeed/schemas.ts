import {
  RANKING_VARIANTS,
  RECOMMENDATIONS_SCHEMA_VERSION,
} from './contracts.ts';

/** JSON Schema descriptor for persisted `RecommendationsFeedProjection` artifacts. */
export const RECOMMENDATIONS_PROJECTION_JSON_SCHEMA = Object.freeze({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'RecommendationsFeedProjection',
  type: 'object',
  additionalProperties: false,
  required: [
    'schemaVersion',
    'projectionId',
    'accountId',
    'profileId',
    'rankingVersion',
    'variant',
    'experimentKey',
    'generatedAtEpochSec',
    'items',
    'suppressedMediaIds',
  ],
  properties: {
    schemaVersion: { type: 'string', const: RECOMMENDATIONS_SCHEMA_VERSION },
    projectionId: { type: 'string', minLength: 1 },
    accountId: { type: 'string', minLength: 1 },
    profileId: { type: 'string', minLength: 1 },
    rankingVersion: { type: 'string', minLength: 1 },
    variant: { type: 'string', enum: Object.values(RANKING_VARIANTS) },
    experimentKey: { type: 'string', minLength: 1 },
    generatedAtEpochSec: { type: 'integer', minimum: 0 },
    items: {
      type: 'array',
      items: {
        type: 'object',
        required: ['mediaId', 'title', 'rank', 'score', 'genres', 'reasons'],
      },
    },
    suppressedMediaIds: { type: 'array', items: { type: 'string' } },
  },
} as const);

/** JSON Schema descriptor for `PartnerWebhookDlqRecord` artifacts. */
export const PARTNER_WEBHOOK_DLQ_JSON_SCHEMA = Object.freeze({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'PartnerWebhookDlqRecord',
  type: 'object',
  additionalProperties: false,
  required: [
    'schemaVersion',
    'deliveryId',
    'partnerId',
    'endpointUrl',
    'projectionId',
    'attemptCount',
    'lastStatusCode',
    'lastErrorCode',
    'payloadSha256',
    'failedAtEpochSec',
  ],
} as const);
