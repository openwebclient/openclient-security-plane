import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import {
  evaluateFeatureFlag,
  FEATURE_FLAG_LIMITS,
  signConfigBundle,
  verifySignedConfigBundle,
  type BundleVerificationResult,
  type EvaluatedFlagResult,
  type EvaluationContext,
  type FeatureFlagAuditEntry,
  type FeatureFlagDefinition,
  type ReleaseChannel,
  type RemoteConfigEntry,
  type RemoteConfigSnapshot,
  type SignedConfigBundle,
  type UpsertFeatureFlagInput,
  type UpsertRemoteConfigInput,
} from '#src/featureFlags/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { SecurityAuditRecord } from '#src/types/event';
import { persistFeatureFlagUpsert, persistRemoteConfigUpsert } from './featureFlagMutations.ts';
import {
  listAllFeatureFlags,
  listAllRemoteConfigs,
  loadFeatureFlag,
  loadRemoteConfig,
  queryFeatureAuditTrail,
} from './featureFlagStore.ts';

/**
 * Schema-validated Feature Flags & Remote Config service with deterministic targeting,
 * release-channel defaults, KMS-signed bundles, and immutable DynamoDB audit trails.
 */
export class FeatureFlagService {
  private readonly config: SecurityPlaneConfig;
  private readonly store: DynamoDocumentStore;
  private readonly cryptoProvider: KmsCryptoProvider;
  private readonly nowEpochSec: () => number;
  private readonly emitAudit: (record: SecurityAuditRecord) => void;

  constructor(
    config: SecurityPlaneConfig,
    store: DynamoDocumentStore,
    cryptoProvider: KmsCryptoProvider,
    nowEpochSec: () => number,
    emitAudit: (record: SecurityAuditRecord) => void,
  ) {
    this.config = config;
    this.store = store;
    this.cryptoProvider = cryptoProvider;
    this.nowEpochSec = nowEpochSec;
    this.emitAudit = emitAudit;
  }

  upsertFlag(input: UpsertFeatureFlagInput, actor = 'operator'): Promise<FeatureFlagDefinition> {
    return persistFeatureFlagUpsert(this.store, input, actor, this.nowEpochSec(), this.emitAudit);
  }

  getFlag(flagKey: string): Promise<FeatureFlagDefinition | null> {
    return loadFeatureFlag(this.store, flagKey);
  }

  listFlags(): Promise<ReadonlyArray<FeatureFlagDefinition>> {
    return listAllFeatureFlags(this.store);
  }

  upsertRemoteConfig(input: UpsertRemoteConfigInput, actor = 'operator'): Promise<RemoteConfigEntry> {
    return persistRemoteConfigUpsert(this.store, input, actor, this.nowEpochSec(), this.emitAudit);
  }

  getRemoteConfig(configKey: string, releaseChannel: ReleaseChannel = 'stable'): Promise<RemoteConfigEntry | null> {
    return loadRemoteConfig(this.store, configKey, releaseChannel);
  }

  listRemoteConfigs(releaseChannel: ReleaseChannel = 'stable'): Promise<ReadonlyArray<RemoteConfigEntry>> {
    return listAllRemoteConfigs(this.store, releaseChannel);
  }

  async evaluateFlag(flagKey: string, context: EvaluationContext = {}): Promise<EvaluatedFlagResult | null> {
    const flag = await this.getFlag(flagKey);

    return flag ? evaluateFeatureFlag(flag, context) : null;
  }

  async evaluateAndSignBundle(context: EvaluationContext = {}): Promise<SignedConfigBundle> {
    const channel: ReleaseChannel = context.releaseChannel ?? 'stable';
    const [allFlags, allConfigs] = await Promise.all([this.listFlags(), this.listRemoteConfigs(channel)]);

    const flags: Record<string, EvaluatedFlagResult> = {};
    for (const flag of allFlags) flags[flag.flagKey] = evaluateFeatureFlag(flag, context);

    const configs: Record<string, RemoteConfigSnapshot> = {};
    for (const cfg of allConfigs) {
      configs[cfg.configKey] = {
        configKey: cfg.configKey,
        namespace: cfg.namespace,
        releaseChannel: cfg.releaseChannel,
        payload: cfg.payload,
        version: cfg.version,
      };
    }

    return signConfigBundle({
      config: this.config,
      crypto: this.cryptoProvider,
      releaseChannel: channel,
      flags: Object.freeze(flags),
      configs: Object.freeze(configs),
      nowEpochSec: this.nowEpochSec(),
      ttlSec: FEATURE_FLAG_LIMITS.bundleTtlSec,
    });
  }

  verifyBundle(bundle: SignedConfigBundle): Promise<BundleVerificationResult> {
    return verifySignedConfigBundle(bundle, this.cryptoProvider, this.config, this.nowEpochSec());
  }

  listAuditTrail(entityKey: string): Promise<ReadonlyArray<FeatureFlagAuditEntry>> {
    return queryFeatureAuditTrail(this.store, entityKey);
  }
}
