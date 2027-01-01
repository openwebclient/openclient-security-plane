import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import {
  WATCH_HISTORY_ERROR_CODES,
  WATCH_HISTORY_LIMITS,
  WatchHistoryError,
  WatchHistoryService,
} from '../index.ts';

function createHarness(initialEpochSec = 1_700_000_000) {
  let now = initialEpochSec;
  const audits: SecurityAuditRecord[] = [];
  const store = createInMemoryDynamoStore(() => now);
  const service = new WatchHistoryService(store, () => now, (rec) => audits.push(rec));
  return { service, audits, advanceBy: (sec: number) => { now += sec; } };
}

describe('WatchHistoryService batch sync, TTL, and privacy deletion', () => {
  it('synchronizes batches consistently, handles replays/rejections, and enforces maxBatchSize', async () => {
    const { service } = createHarness();
    const res = await service.batchSync('acc-1', 'prof-1', [
      { mediaId: 'm1', clientEventId: 'b-1', positionSeconds: 60, durationSeconds: 600 },
      { mediaId: 'm1', clientEventId: 'b-1', positionSeconds: 60, durationSeconds: 600 },
      { mediaId: 'm2', clientEventId: 'b-2', positionSeconds: 9999, durationSeconds: 600 },
    ]);

    assert.equal(res.total, 3);
    assert.equal(res.applied, 1);
    assert.equal(res.replayed, 1);
    assert.equal(res.rejected, 1);
    assert.equal(res.results[2]?.errorCode, WATCH_HISTORY_ERROR_CODES.INVALID_INPUT);

    const oversized = Array.from({ length: WATCH_HISTORY_LIMITS.maxBatchSize + 1 }, (_, i) => ({
      mediaId: `m-${i}`,
      clientEventId: `e-${i}`,
      positionSeconds: 30,
      durationSeconds: 600,
    }));
    await assert.rejects(
      () => service.batchSync('acc-1', 'prof-1', oversized),
      (err: unknown) =>
        err instanceof WatchHistoryError && err.watchHistoryCode === WATCH_HISTORY_ERROR_CODES.BATCH_LIMIT_EXCEEDED,
    );
  });

  it('enforces TTL expiration and privacy deletion for single items and full profiles', async () => {
    const { service, advanceBy } = createHarness();
    await service.recordProgress({
      accountId: 'acc-1',
      profileId: 'prof-1',
      mediaId: 'short-ttl',
      clientEventId: 'evt-ttl',
      positionSeconds: 50,
      durationSeconds: 500,
      ttlSeconds: 120,
    });

    advanceBy(121);
    const purged = await service.purgeExpired();
    assert.equal(purged.purgedRecords, 1);
    assert.equal(purged.purgedReceipts, 1);

    await assert.rejects(
      () => service.getWatchHistoryItem('acc-1', 'prof-1', 'short-ttl'),
      (err: unknown) => err instanceof WatchHistoryError && err.statusCode === 404,
    );

    await service.recordProgress({
      accountId: 'acc-1',
      profileId: 'prof-1',
      mediaId: 'm-keep',
      clientEventId: 'evt-k1',
      positionSeconds: 50,
      durationSeconds: 500,
    });
    await service.recordProgress({
      accountId: 'acc-1',
      profileId: 'prof-1',
      mediaId: 'm-del',
      clientEventId: 'evt-k2',
      positionSeconds: 60,
      durationSeconds: 500,
    });

    const delOne = await service.deleteItem('acc-1', 'prof-1', 'm-del');
    assert.equal(delOne.deletedCount, 1);
    assert.equal((await service.deleteItem('acc-1', 'prof-1', 'm-del')).deletedCount, 0);

    const delAll = await service.deleteProfileHistory('acc-1', 'prof-1');
    assert.equal(delAll.deletedCount, 1);
    assert.equal((await service.listContinueWatching('acc-1', 'prof-1', { includeCompleted: true })).length, 0);
  });
});
