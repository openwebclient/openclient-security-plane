import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import { WATCH_HISTORY_STATUS, WatchHistoryService } from '../index.ts';

function createHarness(initialEpochSec = 1_700_000_000) {
  let now = initialEpochSec;
  const audits: SecurityAuditRecord[] = [];
  const store = createInMemoryDynamoStore(() => now);
  const service = new WatchHistoryService(store, () => now, (rec) => audits.push(rec));
  return { service, audits, advanceBy: (sec: number) => { now += sec; } };
}

describe('WatchHistoryService core progress & continue watching', () => {
  it('enforces idempotent progress writes via clientEventId', async () => {
    const { service, audits } = createHarness();
    const first = await service.recordProgress({
      accountId: 'acc-1',
      profileId: 'prof-1',
      mediaId: 'movie-1',
      clientEventId: 'evt-100',
      positionSeconds: 120,
      durationSeconds: 1000,
    });
    assert.equal(first.idempotentReplay, false);
    assert.equal(first.record.resumeEligible, true);

    const replay = await service.recordProgress({
      accountId: 'acc-1',
      profileId: 'prof-1',
      mediaId: 'movie-1',
      clientEventId: 'evt-100',
      positionSeconds: 999,
      durationSeconds: 1000,
    });
    assert.equal(replay.idempotentReplay, true);
    assert.equal(replay.record.positionSeconds, 120);
    assert.equal(audits.length, 1);
  });

  it('applies server-side resume threshold, completion ratio, and deterministic ordering', async () => {
    const { service, advanceBy } = createHarness();

    await service.recordProgress({
      accountId: 'acc-1',
      profileId: 'prof-1',
      mediaId: 'too-short',
      clientEventId: 'evt-1',
      positionSeconds: 5,
      durationSeconds: 1000,
    });

    advanceBy(10);
    await service.recordProgress({
      accountId: 'acc-1',
      profileId: 'prof-1',
      mediaId: 'movie-a',
      clientEventId: 'evt-2',
      positionSeconds: 120,
      durationSeconds: 1000,
    });

    advanceBy(10);
    await service.recordProgress({
      accountId: 'acc-1',
      profileId: 'prof-1',
      mediaId: 'movie-done',
      clientEventId: 'evt-3',
      positionSeconds: 950,
      durationSeconds: 1000,
    });

    advanceBy(10);
    await service.recordProgress({
      accountId: 'acc-1',
      profileId: 'prof-1',
      mediaId: 'movie-b',
      clientEventId: 'evt-4',
      positionSeconds: 300,
      durationSeconds: 1000,
    });

    const rail = await service.listContinueWatching('acc-1', 'prof-1');
    assert.deepEqual(
      rail.map((item) => item.mediaId),
      ['movie-b', 'movie-a'],
    );

    const all = await service.listContinueWatching('acc-1', 'prof-1', { includeCompleted: true });
    assert.equal(all.length, 4);
    const done = all.find((item) => item.mediaId === 'movie-done');
    assert.equal(done?.status, WATCH_HISTORY_STATUS.COMPLETED);
    assert.equal(done?.completed, true);
    assert.equal(done?.resumeEligible, false);
  });
});
