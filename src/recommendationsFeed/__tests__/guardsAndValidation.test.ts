import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertValidIdentifier,
  isCatalogItem,
  isProjectFeedInput,
  isRankingVariant,
  isRecommendationsErrorCode,
  isViewEvent,
  isViewEventType,
  RANKING_VARIANTS,
  RECOMMENDATIONS_ERROR_CODES,
  RecommendationsFeedError,
  resolveRankingWeights,
  validateProjectFeedInput,
  validateWebhookTarget,
  VIEW_EVENT_TYPES,
  type ProjectFeedInput,
} from '../index.ts';

function makeValidInput(): ProjectFeedInput {
  return {
    accountId: 'acc-1',
    profileId: 'prof-1',
    nowEpochSec: 1_750_000_000,
    events: [
      {
        clientEventId: 'evt-1',
        mediaId: 'm-1',
        eventType: VIEW_EVENT_TYPES.LIKED,
        occurredAtEpochSec: 1_749_999_000,
      },
    ],
    catalog: [
      {
        mediaId: 'm-2',
        title: 'Nebula Drift',
        genres: ['sci-fi'],
        popularityScore: 0.8,
        publishedAtEpochSec: 1_749_900_000,
      },
    ],
  };
}

describe('guards and validation', () => {
  it('validates frozen enum guards', () => {
    assert.equal(isViewEventType('liked'), true);
    assert.equal(isViewEventType('unknown'), false);
    assert.equal(isRankingVariant(RANKING_VARIANTS.AFFINITY_V2), true);
    assert.equal(isRankingVariant('v99'), false);
    assert.equal(isRecommendationsErrorCode(RECOMMENDATIONS_ERROR_CODES.INVALID_INPUT), true);
    assert.equal(isRecommendationsErrorCode('NOPE'), false);
  });

  it('validates ViewEvent, CatalogItem, and ProjectFeedInput', () => {
    const valid = makeValidInput();
    assert.equal(isViewEvent(valid.events[0]), true);
    assert.equal(isCatalogItem(valid.catalog[0]), true);
    assert.equal(isProjectFeedInput(valid), true);
    assert.equal(isProjectFeedInput({ accountId: '' }), false);
    assert.equal(validateProjectFeedInput(valid), 20);
  });

  it('rejects invalid identifiers, empty catalog, and out-of-range weights', () => {
    assert.throws(() => assertValidIdentifier('bad id!', 'accountId'), RecommendationsFeedError);

    const emptyCatalog: ProjectFeedInput = { ...makeValidInput(), catalog: [] };
    assert.throws(() => validateProjectFeedInput(emptyCatalog), RecommendationsFeedError);

    assert.throws(
      () => resolveRankingWeights(RANKING_VARIANTS.CONTROL_V1, { affinityWeight: 1.5 }),
      RecommendationsFeedError,
    );
  });

  it('rejects weak hmacSecret or invalid webhook URL', () => {
    assert.throws(
      () =>
        validateWebhookTarget({
          partnerId: 'partner-1',
          endpointUrl: 'ftp://example.com/hook',
          hmacSecret: 'super-secret-key-123456',
          keyId: 'key-1',
        }),
      RecommendationsFeedError,
    );
    assert.throws(
      () =>
        validateWebhookTarget({
          partnerId: 'partner-1',
          endpointUrl: 'https://example.com/hook',
          hmacSecret: 'short',
          keyId: 'key-1',
        }),
      RecommendationsFeedError,
    );
  });
});
