import { SecurityDomainError } from '#src/errors/index';
import type { RecommendationsErrorCode } from './contracts.ts';

/**
 * Typed domain error for recommendations feed validation, ranking, and webhook failures.
 */
export class RecommendationsFeedError extends SecurityDomainError {
  readonly recommendationsCode: RecommendationsErrorCode;

  constructor(code: RecommendationsErrorCode, message: string, statusCode = 400) {
    super('Recommendations Feed Error', code, message, statusCode);
    this.name = 'RecommendationsFeedError';
    this.recommendationsCode = code;
  }
}
