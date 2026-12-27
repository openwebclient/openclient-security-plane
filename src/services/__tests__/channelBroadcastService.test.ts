import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import { ChannelBroadcastService, ChecksumConflictError } from '../channelBroadcastService.ts';

describe('ChannelBroadcastService', () => {
  it('should reject stale checksum updates with 409 and auto-prune 410 Gone subscribers during broadcast', async () => {
    const store = createInMemoryDynamoStore();
    const svc = new ChannelBroadcastService(store);

    await assert.rejects(() => svc.subscribe('', 'c1', 'wss://ws.example'), TypeError);

    const rev1 = await svc.applyChecksumGuardedState('doc-1', { title: 'Draft 1', blocks: [1] });
    assert.equal(rev1.revision, 1);

    await assert.rejects(
      () => svc.applyChecksumGuardedState('doc-1', { title: 'Stale Write' }, 'deadbeef'),
      (err) => err instanceof ChecksumConflictError && err.statusCode === 409,
    );

    const rev2 = await svc.applyChecksumGuardedState('doc-1', { title: 'Draft 2', blocks: [1, 2] }, rev1.checksum);
    assert.equal(rev2.revision, 2);

    await svc.subscribe('doc-1', 'conn-live', 'wss://ws.example/prod');
    await svc.subscribe('doc-1', 'conn-stale', 'wss://ws.example/prod');
    await svc.subscribe('doc-1', 'conn-err', 'wss://ws.example/prod');

    const deliveredTo: string[] = [];
    const bcast = await svc.broadcast('doc-1', { revision: 2 }, async (sub) => {
      if (sub.connectionId === 'conn-stale') {
        throw Object.assign(new Error('Gone'), { statusCode: 410 });
      }
      if (sub.connectionId === 'conn-err') {
        throw new Error('500 internal');
      }
      deliveredTo.push(sub.connectionId);
    });

    assert.equal(bcast.delivered, 1);
    assert.deepEqual(deliveredTo, ['conn-live']);
    assert.deepEqual(bcast.prunedConnections, ['conn-stale']);
    assert.deepEqual(bcast.failedConnections, ['conn-err']);

    const remaining = await svc.listSubscribers('doc-1');
    assert.deepEqual(remaining.map((r) => r.connectionId).sort(), ['conn-err', 'conn-live']);
  });
});
