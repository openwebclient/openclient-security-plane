/** Schema version for recommendations and feed projection contracts. */
export const RECOMMENDATIONS_SCHEMA_VERSION = '1.0.0' as const;

/** Canonical frozen error codes for recommendations and feed projection. */
export const RECOMMENDATIONS_ERROR_CODES = Object.freeze({
  INVALID_INPUT: 'RECOMMENDATIONS_INVALID_INPUT',
  INVALID_EVENT: 'RECOMMENDATIONS_INVALID_EVENT',
  INVALID_AB_CONFIG: 'RECOMMENDATIONS_INVALID_AB_CONFIG',
  INVALID_WEBHOOK_CONFIG: 'RECOMMENDATIONS_INVALID_WEBHOOK_CONFIG',
  PROJECTION_NOT_FOUND: 'RECOMMENDATIONS_PROJECTION_NOT_FOUND',
  WEBHOOK_DELIVERY_FAILED: 'RECOMMENDATIONS_WEBHOOK_DELIVERY_FAILED',
  PERSISTENCE_FAILED: 'RECOMMENDATIONS_PERSISTENCE_FAILED',
} as const);

/** Union of canonical recommendations error codes. */
export type RecommendationsErrorCode =
  (typeof RECOMMENDATIONS_ERROR_CODES)[keyof typeof RECOMMENDATIONS_ERROR_CODES];

/** Supported view event types driving feed projection. */
export const VIEW_EVENT_TYPES = Object.freeze({
  IMPRESSION: 'impression',
  WATCH_PROGRESS: 'watch_progress',
  WATCH_COMPLETED: 'watch_completed',
  LIKED: 'liked',
  DISMISSED: 'dismissed',
} as const);

/** Union of supported view event types. */
export type ViewEventType = (typeof VIEW_EVENT_TYPES)[keyof typeof VIEW_EVENT_TYPES];

/** Supported deterministic ranking algorithm variants for A/B experiments. */
export const RANKING_VARIANTS = Object.freeze({
  CONTROL_V1: 'control_v1',
  FRESHNESS_V2: 'freshness_v2',
  AFFINITY_V2: 'affinity_v2',
} as const);

/** Union of supported ranking variants. */
export type RankingVariant = (typeof RANKING_VARIANTS)[keyof typeof RANKING_VARIANTS];

/** Partner webhook delivery lifecycle statuses. */
export const WEBHOOK_DELIVERY_STATUSES = Object.freeze({
  DELIVERED: 'delivered',
  DEAD_LETTERED: 'dead_lettered',
} as const);

/** Union of webhook delivery statuses. */
export type WebhookDeliveryStatus =
  (typeof WEBHOOK_DELIVERY_STATUSES)[keyof typeof WEBHOOK_DELIVERY_STATUSES];

/** View event emitted by playback/UI clients. */
export interface ViewEvent {
  readonly clientEventId: string;
  readonly mediaId: string;
  readonly eventType: ViewEventType;
  readonly occurredAtEpochSec: number;
  readonly progressRatio?: number;
  readonly genres?: readonly string[];
}

/** Candidate media catalog item eligible for feed projection. */
export interface CatalogItem {
  readonly mediaId: string;
  readonly title: string;
  readonly genres: readonly string[];
  readonly popularityScore: number;
  readonly publishedAtEpochSec: number;
}

/** Deterministic ranking weight configuration. */
export interface RankingWeights {
  readonly affinityWeight: number;
  readonly freshnessWeight: number;
  readonly popularityWeight: number;
  readonly completionBoost: number;
}

/** Feature-flag-backed A/B experiment configuration. */
export interface AbExperimentConfig {
  readonly experimentKey: string;
  readonly enabled: boolean;
  readonly defaultVariant: RankingVariant;
  readonly rolloutPercent: number;
  readonly treatmentVariant: RankingVariant;
  readonly overrideVariant?: RankingVariant;
}

/** Input payload for projecting a profile recommendations feed. */
export interface ProjectFeedInput {
  readonly accountId: string;
  readonly profileId: string;
  readonly nowEpochSec: number;
  readonly events: readonly ViewEvent[];
  readonly catalog: readonly CatalogItem[];
  readonly limit?: number;
  readonly abConfig?: AbExperimentConfig;
  readonly customWeights?: Partial<RankingWeights>;
}

/** Single ranked item in a projected recommendations feed. */
export interface RankedFeedItem {
  readonly mediaId: string;
  readonly title: string;
  readonly rank: number;
  readonly score: number;
  readonly genres: readonly string[];
  readonly reasons: readonly string[];
}

/** Persisted and returned recommendations feed projection. */
export interface RecommendationsFeedProjection {
  readonly schemaVersion: string;
  readonly projectionId: string;
  readonly accountId: string;
  readonly profileId: string;
  readonly rankingVersion: string;
  readonly variant: RankingVariant;
  readonly experimentKey: string;
  readonly generatedAtEpochSec: number;
  readonly items: readonly RankedFeedItem[];
  readonly suppressedMediaIds: readonly string[];
}

export type {
  PartnerWebhookDeliveryResult,
  PartnerWebhookDlqRecord,
  PartnerWebhookTarget,
} from './webhookContracts.ts';
