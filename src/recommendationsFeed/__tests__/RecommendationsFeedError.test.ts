import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RECOMMENDATIONS_ERROR_CODES, RecommendationsFeedError } from '../index.ts';

describe('RecommendationsFeedError', () => {
  it('sets name, code, message, and HTTP statusCode', () => {
    const err = new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.PROJECTION_NOT_FOUND,
      'Projection missing',
      404,
    );

    assert.equal(err.name, 'RecommendationsFeedError');
    assert.equal(err.recommendationsCode, RECOMMENDATIONS_ERROR_CODES.PROJECTION_NOT_FOUND);
    assert.equal(err.statusCode, 404);
    assert.match(err.message, /Projection missing/);
  });

  it('defaults statusCode to 400', () => {
    const err = new RecommendationsFeedError(
      RECOMMENDATIONS_ERROR_CODES.INVALID_INPUT,
      'Bad input',
    );
    assert.equal(err.statusCode, 400);
  });
});
