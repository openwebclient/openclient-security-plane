import { REDACTED_AUDIT_FIELDS } from '#src/constants/security';
import { SecurityDomainError } from '#src/errors/index';
import { FEATURE_FLAG_LIMITS } from './featureFlagDefaults.ts';
import {
  FEATURE_FLAG_VALUE_TYPES,
  RELEASE_CHANNELS,
  type FeatureFlagValue,
  type FeatureFlagValueType,
  type ReleaseChannel,
  type RolloutRule,
  type UpsertFeatureFlagInput,
  type UpsertRemoteConfigInput,
} from './featureFlagTypes.ts';

const KEY_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const NAMESPACE_PATTERN = /^[a-z0-9][a-z0-9_-]{1,31}$/;
const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function invalidReq(code: string, message: string, statusCode = 400): SecurityDomainError {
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

function validateRolloutRule(rule: RolloutRule, valueType: FeatureFlagValueType, index: number): RolloutRule {
  if (!rule.ruleId || !KEY_PATTERN.test(rule.ruleId)) {
    throw invalidReq('INVALID_RULE', `rules[${index}].ruleId must match ${KEY_PATTERN.source}.`);
  }

  if (!Number.isInteger(rule.priority) || rule.priority < 0) {
    throw invalidReq('INVALID_RULE', `rules[${index}].priority must be a non-negative integer.`);
  }

  if (rule.percentage !== undefined && (typeof rule.percentage !== 'number' || !Number.isFinite(rule.percentage) || rule.percentage < 0 || rule.percentage > 100)) {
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

/** Validates and normalizes a feature-flag upsert request, failing closed on schema violations. */
export function validateFeatureFlagInput(input: UpsertFeatureFlagInput): UpsertFeatureFlagInput {
  if (!isValidFlagKey(input.flagKey)) {
    throw invalidReq('INVALID_FLAG_KEY', `flagKey must match ${KEY_PATTERN.source}.`);
  }
  if (!isValidValueType(input.valueType)) {
    throw invalidReq('INVALID_VALUE_TYPE', `valueType must be one of ${FEATURE_FLAG_VALUE_TYPES.join(', ')}.`);
  }
  if (!matchesFlagValueType(input.defaultValue, input.valueType)) {
    throw invalidReq('INVALID_DEFAULT_VALUE', `defaultValue must match valueType "${input.valueType}".`);
  }
  assertNoSecretsInObject(input.defaultValue, 'defaultValue');

  const rules = input.rules ?? [];
  if (rules.length > FEATURE_FLAG_LIMITS.maxRulesPerFlag) {
    throw invalidReq('TOO_MANY_RULES', `Flag cannot exceed ${FEATURE_FLAG_LIMITS.maxRulesPerFlag} rules.`);
  }

  const seenRuleIds = new Set<string>();
  const validatedRules = rules.map((rule, idx) => {
    const validated = validateRolloutRule(rule, input.valueType, idx);
    if (seenRuleIds.has(validated.ruleId)) {
      throw invalidReq('DUPLICATE_RULE_ID', `Duplicate ruleId "${validated.ruleId}".`);
    }
    seenRuleIds.add(validated.ruleId);
    return validated;
  });

  if (input.channelDefaults) {
    for (const [channel, val] of Object.entries(input.channelDefaults)) {
      if (!isValidReleaseChannel(channel)) {
        throw invalidReq('INVALID_CHANNEL', `Invalid releaseChannel "${channel}".`);
      }
      if (val !== undefined && !matchesFlagValueType(val, input.valueType)) {
        throw invalidReq('INVALID_CHANNEL_DEFAULT', `channelDefaults.${channel} must match "${input.valueType}".`);
      }
      assertNoSecretsInObject(val, `channelDefaults.${channel}`);
    }
  }

  return { ...input, rules: validatedRules };
}

/** Validates a remote-config upsert request, enforcing payload size bounds and secret hygiene. */
export function validateRemoteConfigInput(input: UpsertRemoteConfigInput): UpsertRemoteConfigInput {
  if (!isValidFlagKey(input.configKey)) {
    throw invalidReq('INVALID_CONFIG_KEY', `configKey must match ${KEY_PATTERN.source}.`);
  }

  if (!NAMESPACE_PATTERN.test(input.namespace)) {
    throw invalidReq('INVALID_NAMESPACE', `namespace must match ${NAMESPACE_PATTERN.source}.`);
  }

  if (!isValidReleaseChannel(input.releaseChannel)) {
    throw invalidReq('INVALID_CHANNEL', `releaseChannel must be one of ${RELEASE_CHANNELS.join(', ')}.`);
  }

  if (!isPlainObject(input.payload)) {
    throw invalidReq('INVALID_PAYLOAD', 'Remote config payload must be a JSON object.');
  }

  assertNoSecretsInObject(input.payload, 'payload');

  const bytes = Buffer.byteLength(JSON.stringify(input.payload), 'utf8');
  if (bytes > FEATURE_FLAG_LIMITS.maxConfigPayloadBytes) {
    throw invalidReq('PAYLOAD_TOO_LARGE', `Remote config payload exceeds ${FEATURE_FLAG_LIMITS.maxConfigPayloadBytes} bytes.`, 413);
  }

  return input;
}
