import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInMemoryDynamoStore, DynamoConditionalCheckError } from '#src/storage/dynamoClient';
import { ConditionalWriteConflictError, type DocumentAndTtlKvStorePort } from '../storagePort.ts';

describe('storagePort', () => {
  it('should define ConditionalWriteConflictError as the base conditional conflict contract', async () => {
    const err = new ConditionalWriteConflictError();
    assert.equal(err.name, 'ConditionalWriteConflictError');

    const store: DocumentAndTtlKvStorePort = createInMemoryDynamoStore();
    await store.putItem({ pk: 'DEVICE#1', sk: 'META', value: 'ok' }, { ifNotExists: true });

    await assert.rejects(
      () => store.putItem({ pk: 'DEVICE#1', sk: 'META', value: 'dup' }, { ifNotExists: true }),
      (thrown: unknown) => thrown instanceof ConditionalWriteConflictError && thrown instanceof DynamoConditionalCheckError,
    );
  });
});
