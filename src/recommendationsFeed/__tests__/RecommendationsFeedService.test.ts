import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import {
  RANKING_VARIANTS,
  RECOMMENDATIONS_ERROR_CODES,
  RecommendationsFeedError,
  RecommendationsFeedService,
  VIEW_EVENT_TYPES,
  WEBHOOK_DELIVERY_STATUSES,
  type ProjectFeedInput,
} from '../index.ts';

function buildInput(): ProjectFeedInput {
  return {
    accountId: 'acc-svc',
    profileId: 'prof-svc',
    nowEpochSec: 1_750_000_000,
    events: [
      {
        clientEventId: 'evt-100',
        mediaId: 'm-1',
        eventType: VIEW_EVENT_TYPES.LIKED,
        occurredAtEpochSec: 1_749_999_500,
        genres: ['thriller'],
      },
    ],
    catalog: [
      {
        mediaId: 'm-2',
        title: 'Night Signal',
        genres: ['thriller'],
        popularityScore: 0.85,
        publishedAtEpochSec: 1_749_990_000,
      },
    ],
  };
}

describe('RecommendationsFeedService', () => {
  it('projects feed, deduplicates replayed events, and retrieves persisted projection', async () => {
    const service = new RecommendationsFeedService(
      createInMemoryDynamoStore(() => 1_750_000_000),
    );
    const first = await service.projectFeed(buildInput());
    assert.deepEqual(first.acceptedEventIds, ['evt-100']);
    assert.deepEqual(first.deduplicatedEventIds, []);

    const replay = await service.projectFeed(buildInput());
    assert.deepEqual(replay.acceptedEventIds, []);
    assert.deepEqual(replay.deduplicatedEventIds, ['evt-100']);

    const loaded = await service.getProjection('acc-svc', 'prof-svc', RANKING_VARIANTS.CONTROL_V1);
    assert.equal(loaded.accountId, 'acc-svc');
    assert.equal(loaded.items[0]?.mediaId, 'm-2');
  });

  it('throws PROJECTION_NOT_FOUND when missing', async () => {
    const service = new RecommendationsFeedService(
      createInMemoryDynamoStore(() => 1_750_000_000),
    );
    await assert.rejects(
      () => service.getProjection('acc-none', 'prof-none', RANKING_VARIANTS.CONTROL_V1),
      (err: unknown) =>
        err instanceof RecommendationsFeedError &&
        err.recommendationsCode === RECOMMENDATIONS_ERROR_CODES.PROJECTION_NOT_FOUND,
    );
  });

  it('dispatches webhooks and persists DLQ records on failure', async () => {
    const service = new RecommendationsFeedService(
      createInMemoryDynamoStore(() => 1_750_000_000),
    );
    const { projection } = await service.projectFeed(buildInput());

    const results = await service.dispatchPartnerWebhooks(
      projection,
      [
        {
          partnerId: 'p-dlq',
          endpointUrl: 'https://partner.example.com/dlq',
          hmacSecret: 'secret-key-at-least-16-chars',
          keyId: 'k-1',
          maxAttempts: 2,
          baseDelayMs: 1,
        },
      ],
      1_750_000_010,
      {
        send: async () => ({ statusCode: 502, errorCode: 'BAD_GATEWAY' }),
        sleep: async () => undefined,
      },
    );

    assert.equal(results[0]?.status, WEBHOOK_DELIVERY_STATUSES.DEAD_LETTERED);
    const dlq = await service.listWebhookDlq('acc-svc', 'prof-svc');
    assert.equal(dlq.length, 1);
    assert.equal(dlq[0]?.partnerId, 'p-dlq');
    assert.equal(dlq[0]?.lastStatusCode, 502);
  });
});
