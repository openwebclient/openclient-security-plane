import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import { evaluateAbVariant } from './abConfig.ts';
import {
  RECOMMENDATIONS_ERROR_CODES,
  WEBHOOK_DELIVERY_STATUSES,
  type PartnerWebhookDeliveryResult,
  type PartnerWebhookDlqRecord,
  type PartnerWebhookTarget,
  type ProjectFeedInput,
  type RankingVariant,
  type RecommendationsFeedProjection,
  type ViewEvent,
} from './contracts.ts';
import {
  claimEventReceipt,
  listWebhookDlqRecords,
  loadFeedProjection,
  saveFeedProjection,
  saveWebhookDlqRecord,
} from './projectionStore.ts';
import { computeRecommendationsProjection } from './rankingEngine.ts';
import { RecommendationsFeedError } from './RecommendationsFeedError.ts';
import {
  assertValidIdentifier,
  resolveRankingWeights,
  validateProjectFeedInput,
} from './validation.ts';
import { dispatchPartnerWebhook, type WebhookDispatchDeps } from './webhookDispatcher.ts';

/** Result returned by `RecommendationsFeedService.projectFeed`. */
export interface ProjectFeedResult {
  readonly projection: RecommendationsFeedProjection;
  readonly acceptedEventIds: readonly string[];
  readonly deduplicatedEventIds: readonly string[];
}

/**
 * Service orchestrating event-driven recommendations feed projection,
 * A/B feature-flag variant evaluation, and partner webhook delivery with DLQ.
 */
export class RecommendationsFeedService {
  private readonly store: DynamoDocumentStore;

  constructor(store: DynamoDocumentStore) {
    this.store = store;
  }

  /** Projects and persists a deterministic recommendations feed from view events. */
  async projectFeed(input: ProjectFeedInput): Promise<ProjectFeedResult> {
    const limit = validateProjectFeedInput(input);
    const abResult = evaluateAbVariant(input.accountId, input.profileId, input.abConfig);
    const weights = resolveRankingWeights(abResult.variant, input.customWeights);

    const acceptedEvents: ViewEvent[] = [];
    const acceptedEventIds: string[] = [];
    const deduplicatedEventIds: string[] = [];

    for (const event of input.events) {
      const claimed = await claimEventReceipt(
        this.store,
        input.accountId,
        input.profileId,
        event,
        input.nowEpochSec,
      );
      if (claimed) {
        acceptedEvents.push(event);
        acceptedEventIds.push(event.clientEventId);
      } else {
        deduplicatedEventIds.push(event.clientEventId);
      }
    }

    const projection = computeRecommendationsProjection(
      { ...input, events: acceptedEvents },
      abResult.variant,
      abResult.experimentKey,
      weights,
      limit,
    );
    await saveFeedProjection(this.store, projection);

    return { projection, acceptedEventIds, deduplicatedEventIds };
  }

  /** Loads a previously persisted projection or throws `PROJECTION_NOT_FOUND`. */
  async getProjection(
    accountId: string,
    profileId: string,
    variant: RankingVariant,
  ): Promise<RecommendationsFeedProjection> {
    assertValidIdentifier(accountId, 'accountId');
    assertValidIdentifier(profileId, 'profileId');

    const projection = await loadFeedProjection(this.store, accountId, profileId, variant);
    if (!projection) {
      throw new RecommendationsFeedError(
        RECOMMENDATIONS_ERROR_CODES.PROJECTION_NOT_FOUND,
        `No projection found for ${accountId}/${profileId} (${variant}).`,
        404,
      );
    }
    return projection;
  }

  /** Dispatches a feed projection to partner webhooks, persisting any DLQ records. */
  async dispatchPartnerWebhooks(
    projection: RecommendationsFeedProjection,
    targets: readonly PartnerWebhookTarget[],
    nowEpochSec: number,
    deps: WebhookDispatchDeps,
  ): Promise<readonly PartnerWebhookDeliveryResult[]> {
    const results: PartnerWebhookDeliveryResult[] = [];
    for (const target of targets) {
      const result = await dispatchPartnerWebhook(target, projection, nowEpochSec, deps);
      if (
        result.status === WEBHOOK_DELIVERY_STATUSES.DEAD_LETTERED &&
        result.dlqRecord !== undefined
      ) {
        await saveWebhookDlqRecord(
          this.store,
          projection.accountId,
          projection.profileId,
          result.dlqRecord,
        );
      }
      results.push(result);
    }
    return results;
  }

  /** Lists persisted partner webhook DLQ records for a profile. */
  async listWebhookDlq(
    accountId: string,
    profileId: string,
  ): Promise<readonly PartnerWebhookDlqRecord[]> {
    assertValidIdentifier(accountId, 'accountId');
    assertValidIdentifier(profileId, 'profileId');
    return listWebhookDlqRecords(this.store, accountId, profileId);
  }
}
