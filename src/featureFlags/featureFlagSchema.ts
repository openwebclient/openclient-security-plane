import { FEATURE_FLAG_LIMITS } from './featureFlagDefaults.ts';
import {
  assertNoSecretsInObject,
  invalidReq,
  isPlainObject,
  isValidFlagKey,
  isValidReleaseChannel,
  isValidValueType,
  KEY_PATTERN,
  matchesFlagValueType,
  NAMESPACE_PATTERN,
  validateRolloutRule,
} from './featureFlagRuleSchema.ts';
import {
  FEATURE_FLAG_VALUE_TYPES,
  RELEASE_CHANNELS,
  type UpsertFeatureFlagInput,
  type UpsertRemoteConfigInput,
} from './featureFlagTypes.ts';

export {
  assertNoSecretsInObject,
  isValidFlagKey,
  isValidReleaseChannel,
  isValidValueType,
  matchesFlagValueType,
};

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
