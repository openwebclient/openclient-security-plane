import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  compareSemver,
  computeRolloutBucket,
  evaluateFeatureFlag,
  sortRulesDeterministically,
} from '../featureFlagEvaluator.ts';
import { FEATURE_FLAG_SCHEMA_VERSION, type FeatureFlagDefinition } from '../featureFlagTypes.ts';

const SAMPLE_FLAG: FeatureFlagDefinition = {
  schemaVersion: FEATURE_FLAG_SCHEMA_VERSION,
  flagKey: 'player.dolby_vision',
  valueType: 'boolean',
  defaultValue: false,
  enabled: true,
  rules: [
    {
      ruleId: 'us-tv-rollout',
      priority: 20,
      deviceClasses: ['smart-tv'],
      countries: ['US'],
      minAppVersion: '2.1.0',
      percentage: 100,
      value: true,
    },
    {
      ruleId: 'canary-override',
      priority: 5,
      releaseChannels: ['canary'],
      value: true,
    },
  ],
  channelDefaults: { beta: true, stable: false },
  version: 3,
  updatedAtEpochSec: 1700000000,
  updatedBy: 'operator',
};

describe('featureFlagEvaluator', () => {
  it('computes deterministic rollout buckets and semver comparisons', () => {
    const b1 = computeRolloutBucket('flag.a', 'user-123');
    const b2 = computeRolloutBucket('flag.a', 'user-123');
    assert.equal(b1, b2);
    assert.ok(b1 >= 0 && b1 < 100);

    assert.equal(compareSemver('2.1.0', '2.0.9'), 1);
    assert.equal(compareSemver('2.1.0', '2.1.0'), 0);
    assert.equal(compareSemver('1.9.0', '2.0.0'), -1);
  });

  it('sorts rules deterministically and applies disabled -> rule -> channelDefault -> defaultValue precedence', () => {
    const sorted = sortRulesDeterministically(SAMPLE_FLAG.rules);
    assert.equal(sorted[0]?.ruleId, 'canary-override');
    assert.equal(sorted[1]?.ruleId, 'us-tv-rollout');

    const canaryRes = evaluateFeatureFlag(SAMPLE_FLAG, { releaseChannel: 'canary' });
    assert.equal(canaryRes.value, true);
    assert.equal(canaryRes.reason, 'RULE_MATCH');
    assert.equal(canaryRes.matchedRuleId, 'canary-override');

    const tvRes = evaluateFeatureFlag(SAMPLE_FLAG, {
      userId: 'user-1',
      deviceClass: 'smart-tv',
      countryCode: 'us',
      appVersion: '2.2.0',
      releaseChannel: 'stable',
    });
    assert.equal(tvRes.value, true);
    assert.equal(tvRes.matchedRuleId, 'us-tv-rollout');

    const betaRes = evaluateFeatureFlag(SAMPLE_FLAG, { releaseChannel: 'beta', countryCode: 'CA' });
    assert.equal(betaRes.value, true);
    assert.equal(betaRes.reason, 'CHANNEL_DEFAULT');

    const stableRes = evaluateFeatureFlag(SAMPLE_FLAG, { releaseChannel: 'dev', countryCode: 'CA' });
    assert.equal(stableRes.value, false);
    assert.equal(stableRes.reason, 'DEFAULT_VALUE');

    const disabledRes = evaluateFeatureFlag({ ...SAMPLE_FLAG, enabled: false }, { releaseChannel: 'canary' });
    assert.equal(disabledRes.value, false);
    assert.equal(disabledRes.reason, 'FLAG_DISABLED');
  });

  it('fails closed on partial percentage rules when no userId or deviceId is provided', () => {
    const partialFlag: FeatureFlagDefinition = {
      ...SAMPLE_FLAG,
      rules: [{ ruleId: 'half', priority: 1, percentage: 50, value: true }],
    };

    const anonRes = evaluateFeatureFlag(partialFlag, { releaseChannel: 'dev' });
    assert.equal(anonRes.value, false);
    assert.equal(anonRes.reason, 'DEFAULT_VALUE');
  });
});
