import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isRecordWatchProgressInput,
  isWatchHistoryErrorCode,
  isWatchHistoryRecord,
  isWatchHistoryStatus,
  WATCH_HISTORY_ERROR_CODES,
  WATCH_HISTORY_SCHEMA_VERSION,
  WATCH_HISTORY_STATUS,
} from '../index.ts';

describe('watchHistoryGuards', () => {
  it('freezes canonical status and error-code enums and validates them', () => {
    assert.equal(Object.isFrozen(WATCH_HISTORY_STATUS), true);
    assert.equal(Object.isFrozen(WATCH_HISTORY_ERROR_CODES), true);

    assert.equal(isWatchHistoryStatus('in_progress'), true);
    assert.equal(isWatchHistoryStatus('completed'), true);
    assert.equal(isWatchHistoryStatus('archived'), false);
    assert.equal(isWatchHistoryStatus(null), false);

    assert.equal(isWatchHistoryErrorCode('INVALID_WATCH_HISTORY_INPUT'), true);
    assert.equal(isWatchHistoryErrorCode('WATCH_HISTORY_NOT_FOUND'), true);
    assert.equal(isWatchHistoryErrorCode('UNKNOWN'), false);
  });

  it('validates WatchHistoryRecord and RecordWatchProgressInput payloads', () => {
    const validInput = {
      accountId: 'acc-1',
      profileId: 'prof-1',
      mediaId: 'movie-101',
      clientEventId: 'evt-1',
      positionSeconds: 120,
      durationSeconds: 3600,
    };
    assert.equal(isRecordWatchProgressInput(validInput), true);
    assert.equal(isRecordWatchProgressInput({ ...validInput, positionSeconds: '120' }), false);
    assert.equal(isRecordWatchProgressInput(null), false);

    const validRecord = {
      schemaVersion: WATCH_HISTORY_SCHEMA_VERSION,
      ...validInput,
      progressRatio: 0.033333,
      status: WATCH_HISTORY_STATUS.IN_PROGRESS,
      resumeEligible: true,
      completed: false,
      createdAtEpochSec: 1700000000,
      updatedAtEpochSec: 1700000000,
      ttl: 1707776000,
    };
    assert.equal(isWatchHistoryRecord(validRecord), true);
    assert.equal(isWatchHistoryRecord({ ...validRecord, status: 'bad' }), false);
    assert.equal(isWatchHistoryRecord({ ...validRecord, resumeEligible: 'yes' }), false);
    assert.equal(isWatchHistoryRecord([]), false);
  });
});
