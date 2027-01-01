import {
  RANKING_VARIANTS,
  RECOMMENDATIONS_ERROR_CODES,
  VIEW_EVENT_TYPES,
  WEBHOOK_DELIVERY_STATUSES,
  type CatalogItem,
  type ProjectFeedInput,
  type RankingVariant,
  type RecommendationsErrorCode,
  type RecommendationsFeedProjection,
  type ViewEvent,
  type ViewEventType,
  type WebhookDeliveryStatus,
} from './contracts.ts';

const EVENT_TYPE_VALUES: ReadonlySet<string> = new Set(Object.values(VIEW_EVENT_TYPES));
const VARIANT_VALUES: ReadonlySet<string> = new Set(Object.values(RANKING_VARIANTS));
const ERROR_CODE_VALUES: ReadonlySet<string> = new Set(Object.values(RECOMMENDATIONS_ERROR_CODES));
const DELIVERY_STATUS_VALUES: ReadonlySet<string> = new Set(
  Object.values(WEBHOOK_DELIVERY_STATUSES),
);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((entry) => isNonEmptyString(entry));
}

/** Type guard for canonical `ViewEventType` values. */
export function isViewEventType(value: unknown): value is ViewEventType {
  return typeof value === 'string' && EVENT_TYPE_VALUES.has(value);
}

/** Type guard for canonical `RankingVariant` values. */
export function isRankingVariant(value: unknown): value is RankingVariant {
  return typeof value === 'string' && VARIANT_VALUES.has(value);
}

/** Type guard for canonical `RecommendationsErrorCode` values. */
export function isRecommendationsErrorCode(value: unknown): value is RecommendationsErrorCode {
  return typeof value === 'string' && ERROR_CODE_VALUES.has(value);
}

/** Type guard for canonical `WebhookDeliveryStatus` values. */
export function isWebhookDeliveryStatus(value: unknown): value is WebhookDeliveryStatus {
  return typeof value === 'string' && DELIVERY_STATUS_VALUES.has(value);
}

/** Type guard for `ViewEvent` payloads. */
export function isViewEvent(value: unknown): value is ViewEvent {
  if (!isPlainObject(value)) return false;

  if (
    !isNonEmptyString(value['clientEventId']) ||
    !isNonEmptyString(value['mediaId']) ||
    !isViewEventType(value['eventType']) ||
    !isFiniteNumber(value['occurredAtEpochSec'])
  ) {
    return false;
  }

  if (value['progressRatio'] !== undefined && !isFiniteNumber(value['progressRatio'])) {
    return false;
  }
  if (value['genres'] !== undefined && !isStringArray(value['genres'])) {
    return false;
  }
  return true;
}

/** Type guard for `CatalogItem` payloads. */
export function isCatalogItem(value: unknown): value is CatalogItem {
  if (!isPlainObject(value)) return false;
  return (
    isNonEmptyString(value['mediaId']) &&
    isNonEmptyString(value['title']) &&
    isStringArray(value['genres']) &&
    isFiniteNumber(value['popularityScore']) &&
    isFiniteNumber(value['publishedAtEpochSec'])
  );
}

/** Type guard for `ProjectFeedInput` payloads. */
export function isProjectFeedInput(value: unknown): value is ProjectFeedInput {
  if (!isPlainObject(value)) return false;
  if (
    !isNonEmptyString(value['accountId']) ||
    !isNonEmptyString(value['profileId']) ||
    !isFiniteNumber(value['nowEpochSec'])
  ) {
    return false;
  }
  if (!Array.isArray(value['events']) || !value['events'].every(isViewEvent)) return false;
  if (!Array.isArray(value['catalog']) || !value['catalog'].every(isCatalogItem)) return false;
  return true;
}

/** Type guard for persisted `RecommendationsFeedProjection` records. */
export function isRecommendationsFeedProjection(
  value: unknown,
): value is RecommendationsFeedProjection {
  if (!isPlainObject(value)) return false;
  return (
    isNonEmptyString(value['schemaVersion']) &&
    isNonEmptyString(value['projectionId']) &&
    isNonEmptyString(value['accountId']) &&
    isNonEmptyString(value['profileId']) &&
    isNonEmptyString(value['rankingVersion']) &&
    isRankingVariant(value['variant']) &&
    isNonEmptyString(value['experimentKey']) &&
    isFiniteNumber(value['generatedAtEpochSec']) &&
    Array.isArray(value['items']) &&
    Array.isArray(value['suppressedMediaIds'])
  );
}
