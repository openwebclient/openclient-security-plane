import { RANKING_VARIANTS, type AbExperimentConfig, type RankingVariant, type RankingWeights } from './contracts.ts';

/** DynamoDB partition and sort key prefixes for recommendations feed records. */
export const RECOMMENDATIONS_SORT_KEYS = Object.freeze({
  PK_PREFIX: 'REC_FEED#',
  EVT_PK_PREFIX: 'REC_FEED_EVT#',
  PROJECTION_PREFIX: 'PROJECTION#',
  EVENT_PREFIX: 'EVT#',
  DLQ_PREFIX: 'WEBHOOK_DLQ#',
} as const);

/** Structured audit event identifiers for recommendations feed projection. */
export const RECOMMENDATIONS_AUDIT_EVENTS = Object.freeze({
  FEED_PROJECTED: 'SECURITY_RECOMMENDATIONS_FEED_PROJECTED',
  WEBHOOK_DELIVERED: 'SECURITY_RECOMMENDATIONS_WEBHOOK_DELIVERED',
  WEBHOOK_DEAD_LETTERED: 'SECURITY_RECOMMENDATIONS_WEBHOOK_DEAD_LETTERED',
} as const);

/** Bounded operational limits and defaults for recommendations feed projection. */
export const RECOMMENDATIONS_LIMITS = Object.freeze({
  defaultFeedLimit: 20,
  maxFeedLimit: 100,
  maxEventsPerBatch: 500,
  maxCatalogItems: 1000,
  freshnessHalfLifeSec: 604_800,
  defaultWebhookMaxAttempts: 3,
  maxWebhookAttempts: 8,
  defaultWebhookBaseDelayMs: 100,
  maxWebhookBaseDelayMs: 10_000,
  projectionTtlSec: 2_592_000,
} as const);

/** Deterministic ranking weights keyed by A/B experiment variant. */
export const VARIANT_RANKING_WEIGHTS: Readonly<Record<RankingVariant, RankingWeights>> = Object.freeze({
  [RANKING_VARIANTS.CONTROL_V1]: Object.freeze({
    affinityWeight: 0.45,
    freshnessWeight: 0.25,
    popularityWeight: 0.30,
    completionBoost: 0.15,
  }),
  [RANKING_VARIANTS.FRESHNESS_V2]: Object.freeze({
    affinityWeight: 0.35,
    freshnessWeight: 0.45,
    popularityWeight: 0.20,
    completionBoost: 0.10,
  }),
  [RANKING_VARIANTS.AFFINITY_V2]: Object.freeze({
    affinityWeight: 0.60,
    freshnessWeight: 0.20,
    popularityWeight: 0.20,
    completionBoost: 0.25,
  }),
});

/** Default A/B experiment configuration when none is supplied. */
export const DEFAULT_AB_EXPERIMENT_CONFIG: AbExperimentConfig = Object.freeze({
  experimentKey: 'rec-ranking-default',
  enabled: false,
  defaultVariant: RANKING_VARIANTS.CONTROL_V1,
  rolloutPercent: 0,
  treatmentVariant: RANKING_VARIANTS.AFFINITY_V2,
});

/** Ranking algorithm version strings per variant. */
export const RANKING_VERSION_BY_VARIANT: Readonly<Record<RankingVariant, string>> = Object.freeze({
  [RANKING_VARIANTS.CONTROL_V1]: 'rank-v1.0',
  [RANKING_VARIANTS.FRESHNESS_V2]: 'rank-v2.0-freshness',
  [RANKING_VARIANTS.AFFINITY_V2]: 'rank-v2.0-affinity',
});
