import { SecurityDomainError, type ErrorDescriptor } from '#src/errors/SecurityDomainError';
import { RECOMMENDATIONS_ERROR_CODES, type RecommendationsErrorCode } from './contracts.ts';

/** Exhaustive coupled registry mapping every `RecommendationsErrorCode` to its HTTP status and default message. */
export const RECOMMENDATIONS_ERROR_REGISTRY: Readonly<Record<RecommendationsErrorCode, ErrorDescriptor>> = Object.freeze({
  [RECOMMENDATIONS_ERROR_CODES.INVALID_INPUT]: Object.freeze({
    httpStatus: 400,
    defaultMessage: 'Invalid recommendations feed input.',
  }),
  [RECOMMENDATIONS_ERROR_CODES.INVALID_EVENT]: Object.freeze({
    httpStatus: 400,
    defaultMessage: 'Invalid view event payload.',
  }),
  [RECOMMENDATIONS_ERROR_CODES.INVALID_AB_CONFIG]: Object.freeze({
    httpStatus: 400,
    defaultMessage: 'Invalid A/B experiment configuration.',
  }),
  [RECOMMENDATIONS_ERROR_CODES.INVALID_WEBHOOK_CONFIG]: Object.freeze({
    httpStatus: 400,
    defaultMessage: 'Invalid partner webhook configuration.',
  }),
  [RECOMMENDATIONS_ERROR_CODES.PROJECTION_NOT_FOUND]: Object.freeze({
    httpStatus: 404,
    defaultMessage: 'Recommendations projection not found.',
  }),
  [RECOMMENDATIONS_ERROR_CODES.WEBHOOK_DELIVERY_FAILED]: Object.freeze({
    httpStatus: 502,
    defaultMessage: 'Partner webhook delivery failed.',
  }),
  [RECOMMENDATIONS_ERROR_CODES.PERSISTENCE_FAILED]: Object.freeze({
    httpStatus: 500,
    defaultMessage: 'Recommendations persistence failed.',
  }),
});

/**
 * Typed domain error for recommendations feed validation, ranking, and webhook failures.
 */
export class RecommendationsFeedError extends SecurityDomainError {
  readonly recommendationsCode: RecommendationsErrorCode;

  constructor(
    code: RecommendationsErrorCode,
    message: string = RECOMMENDATIONS_ERROR_REGISTRY[code].defaultMessage,
  ) {
    super('Recommendations Feed Error', code, message, RECOMMENDATIONS_ERROR_REGISTRY[code].httpStatus);
    this.name = 'RecommendationsFeedError';
    this.recommendationsCode = code;
  }
}
