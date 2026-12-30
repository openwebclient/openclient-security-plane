import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_FEATURE_FLAGS,
  DEFAULT_REMOTE_CONFIGS,
  FEATURE_FLAG_LIMITS,
} from '../featureFlagDefaults.ts';

describe('featureFlagDefaults', () => {
  it('exposes bounded operational limits and frozen default flags/configs', () => {
    assert.ok(FEATURE_FLAG_LIMITS.maxRulesPerFlag > 0);
    assert.ok(FEATURE_FLAG_LIMITS.maxConfigPayloadBytes > 0);
    assert.ok(FEATURE_FLAG_LIMITS.bundleTtlSec > 0);
    assert.ok(Object.isFrozen(FEATURE_FLAG_LIMITS));
    assert.ok(DEFAULT_FEATURE_FLAGS.length >= 3);
    assert.ok(DEFAULT_REMOTE_CONFIGS.length >= 2);
  });
});
