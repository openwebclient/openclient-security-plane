import { createHash } from 'node:crypto';
import { DEFAULT_AB_EXPERIMENT_CONFIG } from './constants.ts';
import {
  RECOMMENDATIONS_ERROR_CODES,
  type AbExperimentConfig,
  type RankingVariant,
} from './contracts.ts';
import { isRankingVariant } from './guards.ts';
import { RecommendationsFeedError } from './RecommendationsFeedError.ts';

/** Result of deterministic A/B experiment variant evaluation. */
export interface AbEvaluationResult {
  readonly experimentKey: string;
  readonly variant: RankingVariant;
  readonly bucket: number;
  readonly reason: 'disabled' | 'override' | 'treatment_rollout' | 'control_holdback';
}

/** Validates an `AbExperimentConfig` payload. */
export function validateAbConfig(config: AbExperimentConfig): void {
  if (config.experimentKey.trim().length === 0) {
    throw new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.INVALID_AB_CONFIG,
      'experimentKey must be a non-empty string.',
    );
  }
  if (!isRankingVariant(config.defaultVariant) || !isRankingVariant(config.treatmentVariant)) {
    throw new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.INVALID_AB_CONFIG,
      'defaultVariant and treatmentVariant must be valid RankingVariant values.',
    );
  }

  if (config.overrideVariant !== undefined && !isRankingVariant(config.overrideVariant)) {
    throw new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.INVALID_AB_CONFIG,
      'overrideVariant must be a valid RankingVariant value.',
    );
  }

  if (!Number.isFinite(config.rolloutPercent) || config.rolloutPercent < 0 || config.rolloutPercent > 100) {
    throw new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.INVALID_AB_CONFIG,
      'rolloutPercent must be within [0, 100].',
    );
  }
}

/** Computes a deterministic [0, 99] bucket from account, profile, and experiment key. */
export function computeDeterministicBucket(
  accountId: string,
  profileId: string,
  experimentKey: string,
): number {
  const digest = createHash('sha256')
    .update(`${accountId}:${profileId}:${experimentKey}`)
    .digest();
  const value = digest.readUInt32BE(0);
  return value % 100;
}

/** Evaluates A/B ranking variant deterministically via feature-flag config. */
export function evaluateAbVariant(
  accountId: string,
  profileId: string,
  config: AbExperimentConfig = DEFAULT_AB_EXPERIMENT_CONFIG,
): AbEvaluationResult {
  validateAbConfig(config);
  const bucket = computeDeterministicBucket(accountId, profileId, config.experimentKey);

  if (config.overrideVariant !== undefined) {
    return {
      experimentKey: config.experimentKey,
      variant: config.overrideVariant,
      bucket,
      reason: 'override',
    };
  }

  if (!config.enabled) {
    return {
      experimentKey: config.experimentKey,
      variant: config.defaultVariant,
      bucket,
      reason: 'disabled',
    };
  }

  if (bucket < config.rolloutPercent) {
    return {
      experimentKey: config.experimentKey,
      variant: config.treatmentVariant,
      bucket,
      reason: 'treatment_rollout',
    };
  }
  return {
    experimentKey: config.experimentKey,
    variant: config.defaultVariant,
    bucket,
    reason: 'control_holdback',
  };
}
