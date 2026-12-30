export const FEATURE_FLAG_SCHEMA_VERSION = '1.0.0' as const;

export const RELEASE_CHANNELS = ['dev', 'canary', 'beta', 'stable'] as const;
export type ReleaseChannel = (typeof RELEASE_CHANNELS)[number];

export const FEATURE_FLAG_VALUE_TYPES = ['boolean', 'string', 'number', 'json'] as const;
export type FeatureFlagValueType = (typeof FEATURE_FLAG_VALUE_TYPES)[number];

export type FeatureFlagValue = boolean | string | number | Readonly<Record<string, unknown>>;

/** Deterministic targeting and percentage rollout rule evaluated in priority order. */
export interface RolloutRule {
  readonly ruleId: string;
  readonly priority: number;
  readonly percentage?: number;
  readonly deviceClasses?: ReadonlyArray<string>;
  readonly countries?: ReadonlyArray<string>;
  readonly releaseChannels?: ReadonlyArray<ReleaseChannel>;
  readonly minAppVersion?: string;
  readonly value: FeatureFlagValue;
}

/** Versioned feature flag definition persisted in DynamoDB. */
export interface FeatureFlagDefinition {
  readonly schemaVersion: typeof FEATURE_FLAG_SCHEMA_VERSION;
  readonly flagKey: string;
  readonly valueType: FeatureFlagValueType;
  readonly defaultValue: FeatureFlagValue;
  readonly description?: string;
  readonly enabled: boolean;
  readonly rules: ReadonlyArray<RolloutRule>;
  readonly channelDefaults?: Readonly<Partial<Record<ReleaseChannel, FeatureFlagValue>>>;
  readonly version: number;
  readonly updatedAtEpochSec: number;
  readonly updatedBy: string;
}

/** Input payload accepted when creating or updating a feature flag. */
export interface UpsertFeatureFlagInput {
  readonly flagKey: string;
  readonly valueType: FeatureFlagValueType;
  readonly defaultValue: FeatureFlagValue;
  readonly description?: string;
  readonly enabled: boolean;
  readonly rules?: ReadonlyArray<RolloutRule>;
  readonly channelDefaults?: Readonly<Partial<Record<ReleaseChannel, FeatureFlagValue>>>;
}

/** Versioned remote configuration entry scoped by release channel and key. */
export interface RemoteConfigEntry {
  readonly schemaVersion: typeof FEATURE_FLAG_SCHEMA_VERSION;
  readonly configKey: string;
  readonly namespace: string;
  readonly releaseChannel: ReleaseChannel;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly version: number;
  readonly updatedAtEpochSec: number;
  readonly updatedBy: string;
}

/** Input payload accepted when creating or updating a remote config entry. */
export interface UpsertRemoteConfigInput {
  readonly configKey: string;
  readonly namespace: string;
  readonly releaseChannel: ReleaseChannel;
  readonly payload: Readonly<Record<string, unknown>>;
}

/** Client/device targeting attributes supplied during flag & config evaluation. */
export interface EvaluationContext {
  readonly userId?: string;
  readonly deviceId?: string;
  readonly deviceClass?: string;
  readonly countryCode?: string;
  readonly releaseChannel?: ReleaseChannel;
  readonly appVersion?: string;
}

export type EvaluatedFlagReason =
  | 'FLAG_DISABLED'
  | 'RULE_MATCH'
  | 'CHANNEL_DEFAULT'
  | 'DEFAULT_VALUE';

/** Deterministic result of evaluating a single feature flag for an `EvaluationContext`. */
export interface EvaluatedFlagResult {
  readonly flagKey: string;
  readonly value: FeatureFlagValue;
  readonly valueType: FeatureFlagValueType;
  readonly reason: EvaluatedFlagReason;
  readonly matchedRuleId?: string;
  readonly bucket?: number;
  readonly version: number;
}

/** Lightweight remote config snapshot included inside a signed config bundle. */
export interface RemoteConfigSnapshot {
  readonly configKey: string;
  readonly namespace: string;
  readonly releaseChannel: ReleaseChannel;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly version: number;
}

/** KMS-signed, tamper-evident config & feature-flag evaluation bundle. */
export interface SignedConfigBundle {
  readonly schemaVersion: typeof FEATURE_FLAG_SCHEMA_VERSION;
  readonly issuedAtEpochSec: number;
  readonly expiresAtEpochSec: number;
  readonly releaseChannel: ReleaseChannel;
  readonly flags: Readonly<Record<string, EvaluatedFlagResult>>;
  readonly configs: Readonly<Record<string, RemoteConfigSnapshot>>;
  readonly digestSha256: string;
  readonly signatureJwt: string;
  readonly keyId: string;
}

/** Result of verifying a `SignedConfigBundle` signature, digest, and expiry. */
export interface BundleVerificationResult {
  readonly valid: boolean;
  readonly reason?: string;
  readonly keyId?: string;
  readonly digestSha256: string;
  readonly releaseChannel: ReleaseChannel;
}

export type FeatureFlagAuditAction =
  | 'CREATED'
  | 'UPDATED'
  | 'BUNDLE_SIGNED';

/** Immutable audit trail record for feature-flag and remote-config mutations. */
export interface FeatureFlagAuditEntry {
  readonly auditId: string;
  readonly entityType: 'flag' | 'config';
  readonly entityKey: string;
  readonly action: FeatureFlagAuditAction;
  readonly actor: string;
  readonly version: number;
  readonly timestampEpochSec: number;
  readonly summary: string;
}
