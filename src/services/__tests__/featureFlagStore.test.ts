import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import {
  appendFeatureAudit,
  listAllFeatureFlags,
  listAllRemoteConfigs,
  loadFeatureFlag,
  loadRemoteConfig,
  queryFeatureAuditTrail,
} from '../featureFlagStore.ts';

describe('featureFlagStore', () => {
  it('loads default flags/configs and appends newest-first audit entries', async () => {
    const store = createInMemoryDynamoStore(() => 1_700_000_000);

    const defaultFlag = await loadFeatureFlag(store, 'playback.adaptive_abr');
    assert.equal(defaultFlag?.defaultValue, true);

    const allFlags = await listAllFeatureFlags(store);
    assert.ok(allFlags.length >= 3);

    const defaultCfg = await loadRemoteConfig(store, 'player.timeouts', 'canary');
    assert.equal(defaultCfg?.releaseChannel, 'stable');

    const allCfgs = await listAllRemoteConfigs(store, 'canary');
    assert.ok(allCfgs.length >= 2);

    await appendFeatureAudit(store, 'flag', 'test.flag', 'CREATED', 'op', 1, 100, 'CREATED v1');
    await appendFeatureAudit(store, 'flag', 'test.flag', 'UPDATED', 'op', 2, 200, 'UPDATED v2');

    const trail = await queryFeatureAuditTrail(store, 'test.flag');
    assert.equal(trail.length, 2);
    assert.equal(trail[0]?.action, 'UPDATED');
    assert.equal(trail[1]?.action, 'CREATED');
  });
});
