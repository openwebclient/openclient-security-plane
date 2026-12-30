import { sha256Hex } from '#src/crypto/tokenUtils';
import type {
  EvaluatedFlagResult,
  EvaluationContext,
  FeatureFlagDefinition,
  ReleaseChannel,
  RolloutRule,
} from './featureFlagTypes.ts';

/**
 * Computes a deterministic percentage bucket in `[0, 100)` with 0.01% precision
 * using SHA-256 over `flagKey:subjectKey`.
 */
export function computeRolloutBucket(flagKey: string, subjectKey: string): number {
  const digest = sha256Hex(`${flagKey}:${subjectKey}`);
  const slice = Number.parseInt(digest.slice(0, 8), 16);

  return (slice % 10_000) / 100;
}

/** Compares two `MAJOR.MINOR.PATCH` semver strings, returning `-1`, `0`, or `1`. */
export function compareSemver(left: string, right: string): number {
  const a = left.split('.').map((part) => Number.parseInt(part, 10) || 0);
  const b = right.split('.').map((part) => Number.parseInt(part, 10) || 0);

  for (let i = 0; i < 3; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av < bv) return -1;
    if (av > bv) return 1;
  }

  return 0;
}

/** Returns a deterministically ordered copy of rollout rules (ascending priority, then `ruleId`). */
export function sortRulesDeterministically(rules: ReadonlyArray<RolloutRule>): RolloutRule[] {
  return [...rules].sort((a, b) => a.priority - b.priority || a.ruleId.localeCompare(b.ruleId));
}

function matchesRulePredicates(
  rule: RolloutRule,
  context: EvaluationContext,
  channel: ReleaseChannel,
  bucket: number | undefined,
): boolean {
  if (rule.releaseChannels && rule.releaseChannels.length > 0 && !rule.releaseChannels.includes(channel)) {
    return false;
  }

  if (rule.deviceClasses && rule.deviceClasses.length > 0) {
    const deviceClass = context.deviceClass?.trim().toLowerCase();
    if (!deviceClass || !rule.deviceClasses.some((d) => d.toLowerCase() === deviceClass)) {
      return false;
    }
  }

  if (rule.countries && rule.countries.length > 0) {
    const country = context.countryCode?.trim().toUpperCase();
    if (!country || !rule.countries.some((c) => c.toUpperCase() === country)) {
      return false;
    }
  }

  if (rule.minAppVersion) {
    if (!context.appVersion || compareSemver(context.appVersion, rule.minAppVersion) < 0) {
      return false;
    }
  }

  if (rule.percentage !== undefined) {
    if (rule.percentage <= 0) return false;
    if (rule.percentage < 100) {
      if (bucket === undefined || bucket >= rule.percentage) return false;
    }
  }

  return true;
}

/**
 * Evaluates a feature flag deterministically for an `EvaluationContext`.
 * Precedence: disabled -> sorted targeting/percentage rules -> release-channel default -> flag default.
 */
export function evaluateFeatureFlag(
  flag: FeatureFlagDefinition,
  context: EvaluationContext = {},
): EvaluatedFlagResult {
  if (!flag.enabled) {
    return Object.freeze({
      flagKey: flag.flagKey,
      value: flag.defaultValue,
      valueType: flag.valueType,
      reason: 'FLAG_DISABLED',
      version: flag.version,
    });
  }

  const channel: ReleaseChannel = context.releaseChannel ?? 'stable';
  const subjectKey = context.userId || context.deviceId;
  const bucket = subjectKey ? computeRolloutBucket(flag.flagKey, subjectKey) : undefined;

  for (const rule of sortRulesDeterministically(flag.rules)) {
    if (matchesRulePredicates(rule, context, channel, bucket)) {
      return Object.freeze({
        flagKey: flag.flagKey,
        value: rule.value,
        valueType: flag.valueType,
        reason: 'RULE_MATCH',
        matchedRuleId: rule.ruleId,
        ...(bucket !== undefined ? { bucket } : {}),
        version: flag.version,
      });
    }
  }

  const channelDefault = flag.channelDefaults?.[channel];
  if (channelDefault !== undefined) {
    return Object.freeze({
      flagKey: flag.flagKey,
      value: channelDefault,
      valueType: flag.valueType,
      reason: 'CHANNEL_DEFAULT',
      version: flag.version,
    });
  }

  return Object.freeze({
    flagKey: flag.flagKey,
    value: flag.defaultValue,
    valueType: flag.valueType,
    reason: 'DEFAULT_VALUE',
    version: flag.version,
  });
}
