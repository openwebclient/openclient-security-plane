import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertValidIdentifier,
  DEFAULT_WATCH_HISTORY_POLICY,
  resolveWatchHistoryPolicy,
  validateWatchProgressInput,
  WATCH_HISTORY_ERROR_CODES,
  WatchHistoryError,
} from '../index.ts';

describe('watchHistoryValidation', () => {
  it('validates safe identifiers and rejects delimiter injection or empty strings', () => {
    assert.equal(assertValidIdentifier(' acc-123_ok:1 ', 'accountId'), 'acc-123_ok:1');

    assert.throws(
      () => assertValidIdentifier('acc#inject', 'accountId'),
      (err: unknown) => err instanceof WatchHistoryError && err.watchHistoryCode === WATCH_HISTORY_ERROR_CODES.INVALID_INPUT,
    );
    assert.throws(
      () => assertValidIdentifier(42, 'accountId'),
      (err: unknown) => err instanceof WatchHistoryError && err.statusCode === 400,
    );
  });

  it('resolves policy defaults and rejects invalid overrides', () => {
    assert.deepEqual(resolveWatchHistoryPolicy(), DEFAULT_WATCH_HISTORY_POLICY);
    assert.deepEqual(resolveWatchHistoryPolicy({ resumeThresholdSeconds: 30, completionRatio: 0.95 }), {
      resumeThresholdSeconds: 30,
      completionRatio: 0.95,
      defaultTtlSeconds: DEFAULT_WATCH_HISTORY_POLICY.defaultTtlSeconds,
    });

    assert.throws(() => resolveWatchHistoryPolicy({ resumeThresholdSeconds: -1 }), WatchHistoryError);
    assert.throws(() => resolveWatchHistoryPolicy({ completionRatio: 1.5 }), WatchHistoryError);
    assert.throws(() => resolveWatchHistoryPolicy({ defaultTtlSeconds: 10 }), WatchHistoryError);
  });

  it('validates progress bounds, optional episode metadata, and TTL minimums', () => {
    const clean = validateWatchProgressInput({
      accountId: 'acc-1',
      profileId: 'prof-1',
      mediaId: 'ep-1',
      clientEventId: 'evt-1',
      positionSeconds: 45,
      durationSeconds: 1800,
      seriesId: 'series-9',
      seasonNumber: 2,
      episodeNumber: 5,
      ttlSeconds: 3600,
    });
    assert.equal(clean.seriesId, 'series-9');
    assert.equal(clean.seasonNumber, 2);

    assert.throws(
      () =>
        validateWatchProgressInput({
          accountId: 'acc-1',
          profileId: 'prof-1',
          mediaId: 'ep-1',
          clientEventId: 'evt-2',
          positionSeconds: 2000,
          durationSeconds: 1800,
        }),
      WatchHistoryError,
    );

    assert.throws(
      () =>
        validateWatchProgressInput({
          accountId: 'acc-1',
          profileId: 'prof-1',
          mediaId: 'ep-1',
          clientEventId: 'evt-3',
          positionSeconds: 10,
          durationSeconds: 0,
        }),
      WatchHistoryError,
    );

    assert.throws(
      () =>
        validateWatchProgressInput({
          accountId: 'acc-1',
          profileId: 'prof-1',
          mediaId: 'ep-1',
          clientEventId: 'evt-4',
          positionSeconds: 10,
          durationSeconds: 100,
          ttlSeconds: 5,
        }),
      WatchHistoryError,
    );
  });
});
