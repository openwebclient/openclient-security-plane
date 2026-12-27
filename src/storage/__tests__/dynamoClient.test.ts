import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  createInMemoryDynamoStore,
  DynamoConditionalCheckError,
  type DynamoDocumentStore,
} from '../dynamoClient.ts';

describe('dynamoClient (createInMemoryDynamoStore)', () => {
  let sut: DynamoDocumentStore;
  let nowSec: number;

  beforeEach(() => {
    nowSec = 1_750_400_000;
    sut = createInMemoryDynamoStore(() => nowSec);
  });

  it('should enforce conditional puts and expire TTL records deterministically', async () => {
    await sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#s1', ttl: nowSec + 30, generation: 1 }, { ifNotExists: true });

    await assert.rejects(
      () => sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#s1', ttl: nowSec + 120 }, { ifNotExists: true }),
      (err) => err instanceof DynamoConditionalCheckError && err.name === 'DynamoConditionalCheckError',
    );

    nowSec += 30;
    await sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#s1', ttl: nowSec + 60, generation: 2 }, { ifNotExists: true });
    const stored = await sut.getItem('LEASE#u1', 'SESSION#s1');
    assert.equal(stored?.['generation'], 2);
  });

  it('should filter by skPrefix, sort lexicographically, and drain only expired prefix records', async () => {
    await sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#c', ttl: nowSec + 60 });
    await sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#a', ttl: nowSec + 60 });
    await sut.putItem({ pk: 'LEASE#u1', sk: 'SESSION#b', ttl: nowSec - 1 });
    await sut.putItem({ pk: 'LEASE#u1', sk: 'META#profile', ttl: nowSec + 60 });

    const activeSessions = await sut.queryByPk('LEASE#u1', 'SESSION#');
    assert.deepEqual(activeSessions.map((r) => r.sk), ['SESSION#a', 'SESSION#c']);

    const all = await sut.queryByPk('LEASE#u1');
    assert.deepEqual(all.map((r) => r.sk), ['META#profile', 'SESSION#a', 'SESSION#c']);

    const drained = await sut.drainExpiredByPrefix('LEASE#', nowSec);
    assert.equal(drained.length, 1);
    assert.equal(drained[0]?.sk, 'SESSION#b');

    await sut.deleteItem('LEASE#u1', 'META#profile');
    assert.equal(await sut.getItem('LEASE#u1', 'META#profile'), null);
  });
});
