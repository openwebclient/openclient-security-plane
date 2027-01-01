import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeRecommendationsProjection,
  RANKING_VARIANTS,
  RECOMMENDATIONS_SCHEMA_VERSION,
  VARIANT_RANKING_WEIGHTS,
  VIEW_EVENT_TYPES,
  type ProjectFeedInput,
} from '../index.ts';

const GOLDEN_INPUT: ProjectFeedInput = {
  accountId: 'acc-golden',
  profileId: 'prof-golden',
  nowEpochSec: 1_750_000_000,
  events: [
    {
      clientEventId: 'evt-complete',
      mediaId: 'm-1',
      eventType: VIEW_EVENT_TYPES.WATCH_COMPLETED,
      occurredAtEpochSec: 1_749_990_000,
      genres: ['sci-fi'],
    },
    {
      clientEventId: 'evt-dismiss',
      mediaId: 'm-4',
      eventType: VIEW_EVENT_TYPES.DISMISSED,
      occurredAtEpochSec: 1_749_995_000,
    },
  ],
  catalog: [
    {
      mediaId: 'm-1',
      title: 'Completed Film',
      genres: ['sci-fi'],
      popularityScore: 0.9,
      publishedAtEpochSec: 1_749_900_000,
    },
    {
      mediaId: 'm-2',
      title: 'Sci-Fi Odyssey',
      genres: ['sci-fi'],
      popularityScore: 0.8,
      publishedAtEpochSec: 1_749_950_000,
    },
    {
      mediaId: 'm-3',
      title: 'Quiet Documentary',
      genres: ['documentary'],
      popularityScore: 0.5,
      publishedAtEpochSec: 1_748_000_000,
    },
    {
      mediaId: 'm-4',
      title: 'Dismissed Comedy',
      genres: ['comedy'],
      popularityScore: 0.95,
      publishedAtEpochSec: 1_749_999_000,
    },
  ],
};

describe('rankingEngine golden fixture', () => {
  it('produces deterministic ranked projection and suppresses completed/dismissed items', () => {
    const first = computeRecommendationsProjection(
      GOLDEN_INPUT,
      RANKING_VARIANTS.CONTROL_V1,
      'rec-ranking-default',
      VARIANT_RANKING_WEIGHTS[RANKING_VARIANTS.CONTROL_V1],
      10,
    );
    const second = computeRecommendationsProjection(
      GOLDEN_INPUT,
      RANKING_VARIANTS.CONTROL_V1,
      'rec-ranking-default',
      VARIANT_RANKING_WEIGHTS[RANKING_VARIANTS.CONTROL_V1],
      10,
    );

    assert.deepEqual(first, second);
    assert.equal(first.schemaVersion, RECOMMENDATIONS_SCHEMA_VERSION);
    assert.equal(first.rankingVersion, 'rank-v1.0');
    assert.deepEqual(first.suppressedMediaIds, ['m-1', 'm-4']);
    assert.deepEqual(
      first.items.map((item) => item.mediaId),
      ['m-2', 'm-3'],
    );
    assert.equal(first.items[0]?.rank, 1);
    assert.ok((first.items[0]?.score ?? 0) > (first.items[1]?.score ?? 0));
  });
});
