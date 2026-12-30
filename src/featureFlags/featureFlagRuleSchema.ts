import { REDACTED_AUDIT_FIELDS } from '#src/constants/security';
import { SecurityDomainError } from '#src/errors/index';
import {
  FEATURE_FLAG_VALUE_TYPES,
  RELEASE_CHANNELS,
  type FeatureFlagValue,
  type FeatureFlagValueType,
  type ReleaseChannel,
  type RolloutRule,
} from './featureFlagTypes.ts';

export const KEY_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/;
export const NAMESPACE_PATTERN = /^[a-z0-9][a-z0-9_-]{1,31}$/;
const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;

export function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function invalidReq(code: string, message: string, statusCode = 400): SecurityDomainError {
  return new SecurityDomainError(statusCode === 413 ? 'Payload Too Large' : 'Invalid Request', code, message, statusCode);
}

export function isValidFlagKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

export function isValidReleaseChannel(channel: unknown): channel is ReleaseChannel {
  return typeof channel === 'string' && RELEASE_CHANNELS.some((c) => c === channel);
}

export function isValidValueType(valueType: unknown): valueType is FeatureFlagValueType {
  return typeof valueType === 'string' && FEATURE_FLAG_VALUE_TYPES.some((t) => t === valueType);
}

export function matchesFlagValueType(value: unknown, valueType: FeatureFlagValueType): value is FeatureFlagValue {
  if (valueType === 'boolean') return typeof value === 'boolean';
  if (valueType === 'string') return typeof value === 'string';
  if (valueType === 'number') return typeof value === 'number' && Number.isFinite(value);

  return isPlainObject(value);
}

export function assertNoSecretsInObject(obj: unknown, path = 'payload'): void {
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => assertNoSecretsInObject(item, `${path}[${idx}]`));
    return;
  }
  if (!isPlainObject(obj)) return;

  for (const [key, val] of Object.entries(obj)) {
    if (REDACTED_AUDIT_FIELDS.has(key)) {
      throw invalidReq('SECRET_FIELD_FORBIDDEN', `Remote config must not contain secret-bearing field "${path}.${key}".`);
    }
    assertNoSecretsInObject(val, `${path}.${key}`);
  }
}

/** Validates a single targeting/percentage rollout rule against the parent flag's valueType. */
export function validateRolloutRule(rule: RolloutRule, valueType: FeatureFlagValueType, index: number): RolloutRule {
  if (!rule.ruleId || !KEY_PATTERN.test(rule.ruleId)) {
    throw invalidReq('INVALID_RULE', `rules[${index}].ruleId must match ${KEY_PATTERN.source}.`);
  }

  if (!Number.isInteger(rule.priority) || rule.priority < 0) {
    throw invalidReq('INVALID_RULE', `rules[${index}].priority must be a non-negative integer.`);
  }

  if (
    rule.percentage !== undefined &&
    (typeof rule.percentage !== 'number' || !Number.isFinite(rule.percentage) || rule.percentage < 0 || rule.percentage > 100)
  ) {
    throw invalidReq('INVALID_RULE', `rules[${index}].percentage must be between 0 and 100.`);
  }

  if (rule.releaseChannels && !rule.releaseChannels.every((ch) => isValidReleaseChannel(ch))) {
    throw invalidReq('INVALID_RULE', `rules[${index}].releaseChannels contains an invalid channel.`);
  }

  if (rule.minAppVersion !== undefined && !SEMVER_PATTERN.test(rule.minAppVersion)) {
    throw invalidReq('INVALID_RULE', `rules[${index}].minAppVersion must be MAJOR.MINOR.PATCH.`);
  }

  if (!matchesFlagValueType(rule.value, valueType)) {
    throw invalidReq('INVALID_RULE', `rules[${index}].value must match valueType "${valueType}".`);
  }

  assertNoSecretsInObject(rule.value, `rules[${index}].value`);

  return rule;
}
