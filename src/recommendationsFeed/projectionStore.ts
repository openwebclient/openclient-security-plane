import { DynamoConditionalCheckError, type DynamoDocumentStore } from '#src/storage/dynamoClient';
import { RECOMMENDATIONS_LIMITS, RECOMMENDATIONS_SORT_KEYS } from './constants.ts';
import type {
  PartnerWebhookDlqRecord,
  RankingVariant,
  RecommendationsFeedProjection,
  ViewEvent,
} from './contracts.ts';
import { isRecommendationsFeedProjection } from './guards.ts';

/** Builds DynamoDB partition key for a profile's recommendations feed. */
export function toFeedPk(accountId: string, profileId: string): string {
  return `${RECOMMENDATIONS_SORT_KEYS.PK_PREFIX}${accountId}#${profileId}`;
}

/** Builds DynamoDB sort key for a variant projection. */
export function toProjectionSk(variant: RankingVariant): string {
  return `${RECOMMENDATIONS_SORT_KEYS.PROJECTION_PREFIX}${variant}`;
}

/** Builds DynamoDB partition key for idempotent view event receipts. */
export function toEventReceiptPk(accountId: string, profileId: string): string {
  return `${RECOMMENDATIONS_SORT_KEYS.EVT_PK_PREFIX}${accountId}#${profileId}`;
}

/** Builds DynamoDB sort key for a view event receipt. */
export function toEventReceiptSk(clientEventId: string): string {
  return `${RECOMMENDATIONS_SORT_KEYS.EVENT_PREFIX}${clientEventId}`;
}

/** Builds DynamoDB sort key for a partner webhook DLQ record. */
export function toWebhookDlqSk(partnerId: string, deliveryId: string): string {
  return `${RECOMMENDATIONS_SORT_KEYS.DLQ_PREFIX}${partnerId}#${deliveryId}`;
}

/**
 * Claims an idempotency receipt for a `ViewEvent`. Returns `true` if newly claimed,
 * or `false` if this `clientEventId` was already processed.
 */
export async function claimEventReceipt(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
  event: ViewEvent,
  nowEpochSec: number,
): Promise<boolean> {
  try {
    await store.putItem(
      {
        pk: toEventReceiptPk(accountId, profileId),
        sk: toEventReceiptSk(event.clientEventId),
        ttl: nowEpochSec + RECOMMENDATIONS_LIMITS.projectionTtlSec,
        mediaId: event.mediaId,
        eventType: event.eventType,
        occurredAtEpochSec: event.occurredAtEpochSec,
      },
      { ifNotExists: true },
    );
    return true;
  } catch (error) {
    if (error instanceof DynamoConditionalCheckError) return false;
    throw error;
  }
}

/** Persists a recommendations feed projection in DynamoDB. */
export async function saveFeedProjection(
  store: DynamoDocumentStore,
  projection: RecommendationsFeedProjection,
): Promise<void> {
  await store.putItem({
    pk: toFeedPk(projection.accountId, projection.profileId),
    sk: toProjectionSk(projection.variant),
    ttl: projection.generatedAtEpochSec + RECOMMENDATIONS_LIMITS.projectionTtlSec,
    ...projection,
  });
}

/** Loads a persisted recommendations feed projection for a profile and variant. */
export async function loadFeedProjection(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
  variant: RankingVariant,
): Promise<RecommendationsFeedProjection | null> {
  const row = await store.getItem(toFeedPk(accountId, profileId), toProjectionSk(variant));
  if (!row || !isRecommendationsFeedProjection(row)) return null;
  return row;
}

/** Persists a dead-lettered partner webhook delivery record. */
export async function saveWebhookDlqRecord(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
  record: PartnerWebhookDlqRecord,
): Promise<void> {
  await store.putItem({
    pk: toFeedPk(accountId, profileId),
    sk: toWebhookDlqSk(record.partnerId, record.deliveryId),
    ttl: record.failedAtEpochSec + RECOMMENDATIONS_LIMITS.projectionTtlSec,
    ...record,
  });
}

/** Lists all partner webhook DLQ records for a profile. */
export async function listWebhookDlqRecords(
  store: DynamoDocumentStore,
  accountId: string,
  profileId: string,
): Promise<readonly PartnerWebhookDlqRecord[]> {
  const rows = await store.queryByPk(
    toFeedPk(accountId, profileId),
    RECOMMENDATIONS_SORT_KEYS.DLQ_PREFIX,
  );
  return rows.map((row) => ({
    schemaVersion: String(row['schemaVersion'] ?? ''),
    deliveryId: String(row['deliveryId'] ?? ''),
    partnerId: String(row['partnerId'] ?? ''),
    endpointUrl: String(row['endpointUrl'] ?? ''),
    projectionId: String(row['projectionId'] ?? ''),
    attemptCount: Number(row['attemptCount'] ?? 0),
    lastStatusCode: Number(row['lastStatusCode'] ?? 0),
    lastErrorCode: String(row['lastErrorCode'] ?? ''),
    payloadSha256: String(row['payloadSha256'] ?? ''),
    failedAtEpochSec: Number(row['failedAtEpochSec'] ?? 0),
  }));
}
