import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SecurityDomainError } from '#src/errors/index';
import {
  assertNoSecretsInObject,
  isValidFlagKey,
  isValidReleaseChannel,
  isValidValueType,
  matchesFlagValueType,
  validateFeatureFlagInput,
  validateRemoteConfigInput,
} from '../featureFlagSchema.ts';

describe('featureFlagSchema', () => {
  it('validates flag keys, release channels, and value types', () => {
    assert.equal(isValidFlagKey('playback.adaptive_abr'), true);
    assert.equal(isValidFlagKey('INVALID KEY!'), false);
    assert.equal(isValidReleaseChannel('canary'), true);
    assert.equal(isValidReleaseChannel('nightly'), false);
    assert.equal(isValidValueType('boolean'), true);
    assert.equal(matchesFlagValueType(true, 'boolean'), true);
    assert.equal(matchesFlagValueType('yes', 'boolean'), false);
    assert.equal(matchesFlagValueType({ timeout: 5 }, 'json'), true);
  });

  it('rejects mismatched rule values, duplicate ruleIds, and secret-bearing fields', () => {
    assert.throws(
      () =>
        validateFeatureFlagInput({
          flagKey: 'player.hdr',
          valueType: 'boolean',
          defaultValue: false,
          enabled: true,
          rules: [
            { ruleId: 'dup', priority: 1, value: true },
            { ruleId: 'dup', priority: 2, value: false },
          ],
        }),
      (err: unknown) => err instanceof SecurityDomainError && err.errorCode === 'DUPLICATE_RULE_ID',
    );

    assert.throws(
      () =>
        validateFeatureFlagInput({
          flagKey: 'player.hdr',
          valueType: 'boolean',
          defaultValue: false,
          enabled: true,
          rules: [{ ruleId: 'bad-val', priority: 1, value: 'not-a-bool' }],
        }),
      (err: unknown) => err instanceof SecurityDomainError && err.errorCode === 'INVALID_RULE',
    );

    assert.throws(
      () => assertNoSecretsInObject({ nested: { accessToken: 'raw-secret' } }),
      (err: unknown) => err instanceof SecurityDomainError && err.errorCode === 'SECRET_FIELD_FORBIDDEN',
    );
  });

  it('enforces payload size ceiling and valid namespaces on remote config inputs', () => {
    const valid = validateRemoteConfigInput({
      configKey: 'player.timeouts',
      namespace: 'player',
      releaseChannel: 'beta',
      payload: { manifestTimeoutMs: 4000 },
    });
    assert.equal(valid.configKey, 'player.timeouts');

    assert.throws(
      () =>
        validateRemoteConfigInput({
          configKey: 'player.huge',
          namespace: 'player',
          releaseChannel: 'stable',
          payload: { blob: 'x'.repeat(20_000) },
        }),
      (err: unknown) => err instanceof SecurityDomainError && err.statusCode === 413,
    );
  });
});
