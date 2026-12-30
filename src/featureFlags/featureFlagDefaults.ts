import {
  FEATURE_FLAG_SCHEMA_VERSION,
  type FeatureFlagDefinition,
  type RemoteConfigEntry,
} from './featureFlagTypes.ts';

/** Operational bounds enforced on feature-flag and remote-config payloads. */
export const FEATURE_FLAG_LIMITS = Object.freeze({
  maxRulesPerFlag: 32,
  maxConfigPayloadBytes: 16_384,
  maxAuditEntries: 50,
  bundleTtlSec: 300,
} as const);

/** Built-in safe default feature flags available on cold start without DB writes. */
export const DEFAULT_FEATURE_FLAGS: ReadonlyArray<FeatureFlagDefinition> = Object.freeze([
  {
    schemaVersion: FEATURE_FLAG_SCHEMA_VERSION,
    flagKey: 'playback.adaptive_abr',
    valueType: 'boolean',
    defaultValue: true,
    description: 'Enable adaptive bitrate switching for OTT edge playback.',
    enabled: true,
    rules: [],
    version: 1,
    updatedAtEpochSec: 0,
    updatedBy: 'system:default',
  },
  {
    schemaVersion: FEATURE_FLAG_SCHEMA_VERSION,
    flagKey: 'auth.device_code_polling_v2',
    valueType: 'boolean',
    defaultValue: false,
    description: 'Progressive rollout for RFC 8628 adaptive polling backoff.',
    enabled: true,
    rules: [
      {
        ruleId: 'canary-all',
        priority: 10,
        releaseChannels: ['dev', 'canary'],
        value: true,
      },
    ],
    channelDefaults: { beta: true, stable: false },
    version: 1,
    updatedAtEpochSec: 0,
    updatedBy: 'system:default',
  },
  {
    schemaVersion: FEATURE_FLAG_SCHEMA_VERSION,
    flagKey: 'telemetry.emf_sample_rate',
    valueType: 'number',
    defaultValue: 0.1,
    description: 'Client operational signal sampling ratio (0.0 to 1.0).',
    enabled: true,
    rules: [],
    channelDefaults: { dev: 1, canary: 0.5, beta: 0.25, stable: 0.1 },
    version: 1,
    updatedAtEpochSec: 0,
    updatedBy: 'system:default',
  },
]);

/** Built-in safe default remote config entries available per release channel. */
export const DEFAULT_REMOTE_CONFIGS: ReadonlyArray<RemoteConfigEntry> = Object.freeze([
  {
    schemaVersion: FEATURE_FLAG_SCHEMA_VERSION,
    configKey: 'player.timeouts',
    namespace: 'player',
    releaseChannel: 'stable',
    payload: Object.freeze({
      manifestTimeoutMs: 5000,
      segmentTimeoutMs: 8000,
      maxRetries: 3,
    }),
    version: 1,
    updatedAtEpochSec: 0,
    updatedBy: 'system:default',
  },
  {
    schemaVersion: FEATURE_FLAG_SCHEMA_VERSION,
    configKey: 'auth.session_policy',
    namespace: 'auth',
    releaseChannel: 'stable',
    payload: Object.freeze({
      heartbeatIntervalSec: 30,
      refreshLeadTimeSec: 120,
    }),
    version: 1,
    updatedAtEpochSec: 0,
    updatedBy: 'system:default',
  },
]);
