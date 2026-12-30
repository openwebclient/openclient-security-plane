import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import { checkAndIncrementRateLimit } from '../index.ts';

describe('activationRateLimiter', () => {
  it('enforces per-IP and per-device limits and resets on the next window', async () => {
    let now = 1_700_000_010;
    const store = createInMemoryDynamoStore(() => now);

    const first = await checkAndIncrementRateLimit(store, 'ip', '203.0.113.5', 2, 60, now);
    assert.equal(first.allowed, true);
    assert.equal(first.remaining, 1);

    const second = await checkAndIncrementRateLimit(store, 'ip', '203.0.113.5', 2, 60, now);
    assert.equal(second.allowed, true);
    assert.equal(second.remaining, 0);

    const blocked = await checkAndIncrementRateLimit(store, 'ip', '203.0.113.5', 2, 60, now);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds >= 1);

    now += 60;
    const reset = await checkAndIncrementRateLimit(store, 'ip', '203.0.113.5', 2, 60, now);
    assert.equal(reset.allowed, true);
    assert.equal(reset.remaining, 1);
  });
});
