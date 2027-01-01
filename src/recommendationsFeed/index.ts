export { RecommendationsFeedError } from './RecommendationsFeedError.ts';
export {
  RecommendationsFeedService,
  type ProjectFeedResult,
} from './RecommendationsFeedService.ts';
export {
  computeDeterministicBucket,
  evaluateAbVariant,
  validateAbConfig,
  type AbEvaluationResult,
} from './abConfig.ts';
export {
  runRecommendationsFeedCli,
  type RecommendationsCliResult,
} from './cli.ts';
export {
  DEFAULT_AB_EXPERIMENT_CONFIG,
  RANKING_VERSION_BY_VARIANT,
  RECOMMENDATIONS_AUDIT_EVENTS,
  RECOMMENDATIONS_LIMITS,
  RECOMMENDATIONS_SORT_KEYS,
  VARIANT_RANKING_WEIGHTS,
} from './constants.ts';
export {
  RANKING_VARIANTS,
  RECOMMENDATIONS_ERROR_CODES,
  RECOMMENDATIONS_SCHEMA_VERSION,
  VIEW_EVENT_TYPES,
  WEBHOOK_DELIVERY_STATUSES,
  type AbExperimentConfig,
  type CatalogItem,
  type PartnerWebhookDeliveryResult,
  type PartnerWebhookDlqRecord,
  type PartnerWebhookTarget,
  type ProjectFeedInput,
  type RankedFeedItem,
  type RankingVariant,
  type RankingWeights,
  type RecommendationsErrorCode,
  type RecommendationsFeedProjection,
  type ViewEvent,
  type ViewEventType,
  type WebhookDeliveryStatus,
} from './contracts.ts';
export {
  isCatalogItem,
  isProjectFeedInput,
  isRankingVariant,
  isRecommendationsErrorCode,
  isRecommendationsFeedProjection,
  isViewEvent,
  isViewEventType,
  isWebhookDeliveryStatus,
} from './guards.ts';
export {
  claimEventReceipt,
  listWebhookDlqRecords,
  loadFeedProjection,
  saveFeedProjection,
  saveWebhookDlqRecord,
  toEventReceiptPk,
  toEventReceiptSk,
  toFeedPk,
  toProjectionSk,
  toWebhookDlqSk,
} from './projectionStore.ts';
export { computeRecommendationsProjection } from './rankingEngine.ts';
export {
  PARTNER_WEBHOOK_DLQ_JSON_SCHEMA,
  RECOMMENDATIONS_PROJECTION_JSON_SCHEMA,
} from './schemas.ts';
export {
  assertValidIdentifier,
  resolveRankingWeights,
  validateProjectFeedInput,
  validateWebhookTarget,
} from './validation.ts';
export {
  dispatchPartnerWebhook,
  type WebhookDispatchDeps,
  type WebhookTransportRequest,
  type WebhookTransportResponse,
} from './webhookDispatcher.ts';
export {
  signWebhookPayload,
  verifyWebhookSignature,
} from './webhookSigning.ts';
export { buildProfileSignals, type ProfileSignals } from './signalBuilder.ts';
