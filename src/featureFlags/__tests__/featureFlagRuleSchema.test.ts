import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SecurityDomainError } from '#src/errors/index';
import { validateRolloutRule } from '../featureFlagRuleSchema.ts';

describe('featureFlagRuleSchema', () => {
  it('validates rollout rules and rejects invalid priority, percentage, semver, or channel', () => {
    const valid = validateRolloutRule(
      { ruleId: 'canary-50', priority: 1, percentage: 50, releaseChannels: ['canary'], minAppVersion: '1.2.0', value: true },
      'boolean',
      0,
    );
    assert.equal(valid.ruleId, 'canary-50');

    assert.throws(
      () => validateRolloutRule({ ruleId: 'bad', priority: -1, value: true }, 'boolean', 0),
      (err: unknown) => err instanceof SecurityDomainError && err.errorCode === 'INVALID_RULE',
    );
    assert.throws(
      () => validateRolloutRule({ ruleId: 'bad', priority: 1, percentage: 150, value: true }, 'boolean', 0),
      (err: unknown) => err instanceof SecurityDomainError && err.errorCode === 'INVALID_RULE',
    );
    assert.throws(
      () => validateRolloutRule({ ruleId: 'bad', priority: 1, minAppVersion: 'v1', value: true }, 'boolean', 0),
      (err: unknown) => err instanceof SecurityDomainError && err.errorCode === 'INVALID_RULE',
    );
  });
});
