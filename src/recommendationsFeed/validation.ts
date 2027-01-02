import { SAFE_IDENTIFIER_128_PATTERN } from '#src/constants/index';
import { RECOMMENDATIONS_LIMITS, VARIANT_RANKING_WEIGHTS } from './constants.ts';
import {
  RECOMMENDATIONS_ERROR_CODES,
  type PartnerWebhookTarget,
  type ProjectFeedInput,
  type RankingVariant,
  type RankingWeights,
} from './contracts.ts';
import { isCatalogItem, isViewEvent } from './guards.ts';
import { RecommendationsFeedError } from './RecommendationsFeedError.ts';

/** Validates an identifier against safe bounded characters. */
export function assertValidIdentifier(value: string, fieldName: string): string {
  const trimmed = value.trim();
  if (!SAFE_IDENTIFIER_128_PATTERN.test(trimmed)) {
    throw new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.INVALID_INPUT,
      `Invalid ${fieldName}: must be 1-128 characters matching [a-zA-Z0-9._:-].`,
    );
  }
  return trimmed;
}

/** Validates a `ProjectFeedInput` payload and returns normalized feed limit. */
export function validateProjectFeedInput(input: ProjectFeedInput): number {
  assertValidIdentifier(input.accountId, 'accountId');
  assertValidIdentifier(input.profileId, 'profileId');

  if (!Number.isFinite(input.nowEpochSec) || input.nowEpochSec < 0) {
    throw new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.INVALID_INPUT,
      'nowEpochSec must be a non-negative finite number.',
    );
  }
  if (input.events.length > RECOMMENDATIONS_LIMITS.maxEventsPerBatch) {
    throw new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.INVALID_EVENT,
      `events batch exceeds limit of ${RECOMMENDATIONS_LIMITS.maxEventsPerBatch}.`,
    );
  }
  if (input.catalog.length === 0 || input.catalog.length > RECOMMENDATIONS_LIMITS.maxCatalogItems) {
    throw new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.INVALID_INPUT,
      `catalog must contain between 1 and ${RECOMMENDATIONS_LIMITS.maxCatalogItems} items.`,
    );
  }

  for (const event of input.events) {
    if (!isViewEvent(event) || event.occurredAtEpochSec < 0) {
      throw new RecommendationsFeedError(
        RECOMMENDATIONS_ERROR_CODES.INVALID_EVENT,
        'Each view event must include valid clientEventId, mediaId, eventType, and non-negative occurredAtEpochSec.',
      );
    }
    if (event.progressRatio !== undefined && (event.progressRatio < 0 || event.progressRatio > 1)) {
      throw new RecommendationsFeedError(
        RECOMMENDATIONS_ERROR_CODES.INVALID_EVENT,
        `progressRatio for event ${event.clientEventId} must be within [0, 1].`,
      );
    }
  }

  for (const item of input.catalog) {
    if (!isCatalogItem(item) || item.popularityScore < 0 || item.popularityScore > 1) {
      throw new RecommendationsFeedError(
        RECOMMENDATIONS_ERROR_CODES.INVALID_INPUT,
        `Catalog item ${item.mediaId} must have popularityScore within [0, 1] and non-empty genres.`,
      );
    }
  }

  const limit = input.limit ?? RECOMMENDATIONS_LIMITS.defaultFeedLimit;
  if (!Number.isInteger(limit) || limit < 1 || limit > RECOMMENDATIONS_LIMITS.maxFeedLimit) {
    throw new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.INVALID_INPUT,
      `limit must be an integer between 1 and ${RECOMMENDATIONS_LIMITS.maxFeedLimit}.`,
    );
  }
  return limit;
}

/** Resolves ranking weights for a variant with optional validated overrides. */
export function resolveRankingWeights(
  variant: RankingVariant,
  customWeights?: Partial<RankingWeights>,
): RankingWeights {
  const base = VARIANT_RANKING_WEIGHTS[variant];
  if (!customWeights) return base;

  const merged: RankingWeights = {
    affinityWeight: customWeights.affinityWeight ?? base.affinityWeight,
    freshnessWeight: customWeights.freshnessWeight ?? base.freshnessWeight,
    popularityWeight: customWeights.popularityWeight ?? base.popularityWeight,
    completionBoost: customWeights.completionBoost ?? base.completionBoost,
  };

  for (const [key, val] of Object.entries(merged)) {
    if (!Number.isFinite(val) || val < 0 || val > 1) {
      throw new RecommendationsFeedError(
        RECOMMENDATIONS_ERROR_CODES.INVALID_INPUT,
        `Weight ${key} must be a finite number within [0, 1].`,
      );
    }
  }
  return merged;
}

/** Validates a partner webhook target configuration. */
export function validateWebhookTarget(target: PartnerWebhookTarget): void {
  assertValidIdentifier(target.partnerId, 'partnerId');
  assertValidIdentifier(target.keyId, 'keyId');
  if (target.hmacSecret.trim().length < 16) {
    throw new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.INVALID_WEBHOOK_CONFIG,
      'hmacSecret must be at least 16 characters.',
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(target.endpointUrl);
  } catch {
    throw new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.INVALID_WEBHOOK_CONFIG,
      'endpointUrl must be a valid URL.',
    );
  }

  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.INVALID_WEBHOOK_CONFIG,
      'endpointUrl protocol must be https or http.',
    );
  }

  if (
    target.maxAttempts !== undefined &&
    (!Number.isInteger(target.maxAttempts) ||
      target.maxAttempts < 1 ||
      target.maxAttempts > RECOMMENDATIONS_LIMITS.maxWebhookAttempts)
  ) {
    throw new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.INVALID_WEBHOOK_CONFIG,
      `maxAttempts must be an integer between 1 and ${RECOMMENDATIONS_LIMITS.maxWebhookAttempts}.`,
    );
  }
}
