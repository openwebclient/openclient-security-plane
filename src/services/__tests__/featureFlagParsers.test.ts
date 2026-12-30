import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseAuditRecord,
  parseFlagRecord,
  parseRemoteConfigRecord,
  toAuditPk,
  toConfigPk,
  toFlagPk,
} from '../featureFlagParsers.ts';

describe('featureFlagParsers', () => {
  it('formats DynamoDB LeadingKeys partition keys and parses valid/invalid records', () => {
    assert.equal(toFlagPk('player.abr'), 'FEATURE_FLAG#player.abr');
    assert.equal(toConfigPk('beta', 'player.timeouts'), 'REMOTE_CONFIG#beta#player.timeouts');
    assert.equal(toAuditPk('player.abr'), 'FEATURE_AUDIT#player.abr');

    assert.equal(parseFlagRecord(null), null);
    assert.equal(parseFlagRecord({ pk: 'x', sk: 'DEF' }), null);

    const parsedFlag = parseFlagRecord({
      pk: 'FEATURE_FLAG#player.abr',
      sk: 'DEF',
      flagKey: 'player.abr',
      valueType: 'boolean',
      defaultValue: true,
      enabled: true,
      rules: [],
      version: 2,
      updatedAtEpochSec: 1700000000,
      updatedBy: 'op',
    });
    assert.equal(parsedFlag?.flagKey, 'player.abr');
    assert.equal(parsedFlag?.version, 2);

    assert.equal(parseRemoteConfigRecord({ pk: 'x', sk: 'DEF' }), null);
    const parsedCfg = parseRemoteConfigRecord({
      pk: 'REMOTE_CONFIG#beta#player.timeouts',
      sk: 'DEF',
      configKey: 'player.timeouts',
      namespace: 'player',
      releaseChannel: 'beta',
      payload: { timeoutMs: 5000 },
      version: 1,
      updatedAtEpochSec: 1700000000,
      updatedBy: 'op',
    });
    assert.equal(parsedCfg?.releaseChannel, 'beta');

    assert.equal(parseAuditRecord({ pk: 'x', sk: '1' }), null);
    const parsedAudit = parseAuditRecord({
      pk: 'FEATURE_AUDIT#player.abr',
      sk: '001700000000#a1',
      auditId: 'a1',
      entityType: 'flag',
      entityKey: 'player.abr',
      action: 'CREATED',
      actor: 'op',
      version: 1,
      timestampEpochSec: 1700000000,
      summary: 'CREATED flag v1',
    });
    assert.equal(parsedAudit?.action, 'CREATED');
  });
});
