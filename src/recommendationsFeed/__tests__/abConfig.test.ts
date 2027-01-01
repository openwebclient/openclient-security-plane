import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeDeterministicBucket,
  evaluateAbVariant,
  RANKING_VARIANTS,
  RecommendationsFeedError,
} from '../index.ts';

describe('abConfig', () => {
  it('computes stable deterministic buckets in [0, 99]', () => {
    const b1 = computeDeterministicBucket('acc-1', 'prof-1', 'exp-ranking');
    const b2 = computeDeterministicBucket('acc-1', 'prof-1', 'exp-ranking');
    assert.equal(b1, b2);
    assert.ok(b1 >= 0 && b1 < 100);
  });

  it('respects overrideVariant, disabled holdback, and rolloutPercent', () => {
    const disabled = evaluateAbVariant('acc-1', 'prof-1', {
      experimentKey: 'exp-1',
      enabled: false,
      defaultVariant: RANKING_VARIANTS.CONTROL_V1,
      rolloutPercent: 100,
      treatmentVariant: RANKING_VARIANTS.FRESHNESS_V2,
    });
    assert.equal(disabled.variant, RANKING_VARIANTS.CONTROL_V1);
    assert.equal(disabled.reason, 'disabled');

    const overridden = evaluateAbVariant('acc-1', 'prof-1', {
      experimentKey: 'exp-1',
      enabled: true,
      defaultVariant: RANKING_VARIANTS.CONTROL_V1,
      rolloutPercent: 0,
      treatmentVariant: RANKING_VARIANTS.FRESHNESS_V2,
      overrideVariant: RANKING_VARIANTS.AFFINITY_V2,
    });
    assert.equal(overridden.variant, RANKING_VARIANTS.AFFINITY_V2);
    assert.equal(overridden.reason, 'override');

    const fullRollout = evaluateAbVariant('acc-1', 'prof-1', {
      experimentKey: 'exp-1',
      enabled: true,
      defaultVariant: RANKING_VARIANTS.CONTROL_V1,
      rolloutPercent: 100,
      treatmentVariant: RANKING_VARIANTS.FRESHNESS_V2,
    });
    assert.equal(fullRollout.variant, RANKING_VARIANTS.FRESHNESS_V2);
    assert.equal(fullRollout.reason, 'treatment_rollout');
  });

  it('rejects invalid rolloutPercent', () => {
    assert.throws(
      () =>
        evaluateAbVariant('acc-1', 'prof-1', {
          experimentKey: 'exp-1',
          enabled: true,
          defaultVariant: RANKING_VARIANTS.CONTROL_V1,
          rolloutPercent: 120,
          treatmentVariant: RANKING_VARIANTS.FRESHNESS_V2,
        }),
      RecommendationsFeedError,
    );
  });
});
