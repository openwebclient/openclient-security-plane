import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DynamoConditionalCheckError, type DynamoRecord } from '#src/storage/dynamoClient';
import { createAwsSdkDynamoStore, type AwsDynamoTransport } from '../awsSdkDynamoStore.ts';

describe('createAwsSdkDynamoStore', () => {
  it('should throw TypeError when tableName is blank', () => {
    const noopTransport: AwsDynamoTransport = {
      async getItem() { return null; },
      async putItem() {},
      async queryByPk() { return []; },
      async deleteItem() {},
    };
    assert.throws(() => createAwsSdkDynamoStore({ tableName: '  ', transport: noopTransport }), TypeError);
  });

  it('should filter expired TTL records and map ConditionalCheckFailedException to DynamoConditionalCheckError', async () => {
    const backed = new Map<string, DynamoRecord>();
    const transport: AwsDynamoTransport = {
      async getItem({ key }) {
        return backed.get(`${key.pk}|${key.sk}`) ?? null;
      },
      async putItem({ item, conditionExpression }) {
        const composite = `${item.pk}|${item.sk}`;
        if (conditionExpression && backed.has(composite)) {
          const err = new Error('Conditional check failed');
          err.name = 'ConditionalCheckFailedException';
          throw err;
        }
        backed.set(composite, item);
      },
      async queryByPk({ pk, skPrefix }) {
        return [...backed.values()].filter(
          (r) => r.pk === pk && (!skPrefix || r.sk.startsWith(skPrefix)),
        );
      },
      async deleteItem({ key }) {
        backed.delete(`${key.pk}|${key.sk}`);
      },
    };

    const sut = createAwsSdkDynamoStore({ tableName: 'sec-plane-dev', transport, nowEpochSec: () => 1000 });

    await sut.putItem({ pk: 'LEASE#u1', sk: 'ACTIVE#1', ttl: 1200 }, { ifNotExists: true });
    await assert.rejects(
      () => sut.putItem({ pk: 'LEASE#u1', sk: 'ACTIVE#1', ttl: 1200 }, { ifNotExists: true }),
      DynamoConditionalCheckError,
    );

    await sut.putItem({ pk: 'LEASE#u1', sk: 'ACTIVE#expired', ttl: 900 });
    assert.equal(await sut.getItem('LEASE#u1', 'ACTIVE#expired'), null);

    const active = await sut.queryByPk('LEASE#u1', 'ACTIVE#');
    assert.equal(active.length, 1);
    assert.equal(active[0]?.sk, 'ACTIVE#1');

    await sut.deleteItem('LEASE#u1', 'ACTIVE#1');
    assert.equal(await sut.getItem('LEASE#u1', 'ACTIVE#1'), null);
    assert.deepEqual(await sut.drainExpiredByPrefix('LEASE#', 1000), []);
  });
});
