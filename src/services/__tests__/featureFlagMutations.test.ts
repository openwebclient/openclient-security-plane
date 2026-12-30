import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import { persistFeatureFlagUpsert, persistRemoteConfigUpsert } from '../featureFlagMutations.ts';

describe('featureFlagMutations', () => {
  it('increments versions and emits security audit records on flag and config upserts', async () => {
    const store = createInMemoryDynamoStore(() => 1_700_000_000);
    const audits: SecurityAuditRecord[] = [];

    const flag = await persistFeatureFlagUpsert(
      store,
      { flagKey: 'mut.flag', valueType: 'boolean', defaultValue: true, enabled: true },
      'op',
      1_700_000_000,
      (rec) => audits.push(rec),
    );
    assert.equal(flag.version, 1);

    const cfg = await persistRemoteConfigUpsert(
      store,
      { configKey: 'mut.cfg', namespace: 'player', releaseChannel: 'beta', payload: { x: 1 } },
      'op',
      1_700_000_010,
      (rec) => audits.push(rec),
    );
    assert.equal(cfg.version, 1);
    assert.equal(audits.length, 2);
  });
});
