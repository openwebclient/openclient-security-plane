import crypto from 'node:crypto';
import { SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import {
  DEFAULT_FEATURE_FLAGS,
  DEFAULT_REMOTE_CONFIGS,
  evaluateFeatureFlag,
  FEATURE_FLAG_LIMITS,
  FEATURE_FLAG_SCHEMA_VERSION,
  signConfigBundle,
  validateFeatureFlagInput,
  validateRemoteConfigInput,
  verifySignedConfigBundle,
  type BundleVerificationResult,
  type EvaluatedFlagResult,
  type EvaluationContext,
  type FeatureFlagAuditAction,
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
import {
  CONFIG_INDEX_PK,
  FLAG_INDEX_PK,
  parseAuditRecord,
  parseFlagRecord,
  parseRemoteConfigRecord,
  toAuditPk,
  toConfigPk,
  toFlagPk,
} from './featureFlagParsers.ts';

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

  private async appendAudit(
    entityType: 'flag' | 'config',
    entityKey: string,
    action: FeatureFlagAuditAction,
    actor: string,
    version: number,
    summary: string,
  ): Promise<void> {
    const timestampEpochSec = this.nowEpochSec();
    const auditId = crypto.randomUUID();
    const sk = `${String(timestampEpochSec).padStart(12, '0')}#${auditId}`;

    await this.store.putItem({
      pk: toAuditPk(entityKey),
      sk,
      auditId,
      entityType,
      entityKey,
      action,
      actor,
      version,
      timestampEpochSec,
      summary,
    });
  }

  async upsertFlag(input: UpsertFeatureFlagInput, actor = 'operator'): Promise<FeatureFlagDefinition> {
    const validated = validateFeatureFlagInput(input);
    const existing = await this.getFlag(validated.flagKey);
    const version = existing ? existing.version + 1 : 1;
    const now = this.nowEpochSec();

    const definition: FeatureFlagDefinition = {
      schemaVersion: FEATURE_FLAG_SCHEMA_VERSION,
      flagKey: validated.flagKey,
      valueType: validated.valueType,
      defaultValue: validated.defaultValue,
      ...(validated.description !== undefined ? { description: validated.description } : {}),
      enabled: validated.enabled,
      rules: validated.rules ?? [],
      ...(validated.channelDefaults !== undefined ? { channelDefaults: validated.channelDefaults } : {}),
      version,
      updatedAtEpochSec: now,
      updatedBy: actor,
    };

    await this.store.putItem({ pk: toFlagPk(definition.flagKey), sk: 'DEF', ...definition });
    await this.store.putItem({ pk: FLAG_INDEX_PK, sk: definition.flagKey, flagKey: definition.flagKey, version });

    const action: FeatureFlagAuditAction = existing ? 'UPDATED' : 'CREATED';
    await this.appendAudit('flag', definition.flagKey, action, actor, version, `${action} flag v${version}`);
    this.emitAudit({
      timestamp: new Date(now * 1000).toISOString(),
      correlationId: `ff-${definition.flagKey}-v${version}`,
      eventType: SECURITY_AUDIT_EVENTS.FEATURE_FLAG_UPDATED,
      severity: 'INFO',
      details: { actor, flagKey: definition.flagKey, version, enabled: definition.enabled },
    });

    return Object.freeze(definition);
  }

  async getFlag(flagKey: string): Promise<FeatureFlagDefinition | null> {
    const stored = parseFlagRecord(await this.store.getItem(toFlagPk(flagKey), 'DEF'));
    if (stored) return stored;

    return DEFAULT_FEATURE_FLAGS.find((f) => f.flagKey === flagKey) ?? null;
  }

  async listFlags(): Promise<ReadonlyArray<FeatureFlagDefinition>> {
    const map = new Map<string, FeatureFlagDefinition>();
    for (const def of DEFAULT_FEATURE_FLAGS) map.set(def.flagKey, def);

    const indexRecords = await this.store.queryByPk(FLAG_INDEX_PK);
    const loaded = await Promise.all(
      indexRecords.map(async (row) => parseFlagRecord(await this.store.getItem(toFlagPk(String(row['flagKey'] ?? row.sk)), 'DEF'))),
    );
    for (const flag of loaded) {
      if (flag) map.set(flag.flagKey, flag);
    }

    return [...map.values()].sort((a, b) => a.flagKey.localeCompare(b.flagKey));
  }

  async upsertRemoteConfig(input: UpsertRemoteConfigInput, actor = 'operator'): Promise<RemoteConfigEntry> {
    const validated = validateRemoteConfigInput(input);
    const existing = await this.getRemoteConfig(validated.configKey, validated.releaseChannel);
    const version = existing ? existing.version + 1 : 1;
    const now = this.nowEpochSec();

    const entry: RemoteConfigEntry = {
      schemaVersion: FEATURE_FLAG_SCHEMA_VERSION,
      configKey: validated.configKey,
      namespace: validated.namespace,
      releaseChannel: validated.releaseChannel,
      payload: validated.payload,
      version,
      updatedAtEpochSec: now,
      updatedBy: actor,
    };

    const pk = toConfigPk(entry.releaseChannel, entry.configKey);
    await this.store.putItem({ pk, sk: 'DEF', ...entry });
    await this.store.putItem({
      pk: CONFIG_INDEX_PK,
      sk: `${entry.releaseChannel}#${entry.configKey}`,
      configKey: entry.configKey,
      releaseChannel: entry.releaseChannel,
      version,
    });

    const action: FeatureFlagAuditAction = existing ? 'UPDATED' : 'CREATED';
    await this.appendAudit('config', entry.configKey, action, actor, version, `${action} ${entry.releaseChannel} v${version}`);
    this.emitAudit({
      timestamp: new Date(now * 1000).toISOString(),
      correlationId: `rc-${entry.releaseChannel}-${entry.configKey}-v${version}`,
      eventType: SECURITY_AUDIT_EVENTS.REMOTE_CONFIG_UPDATED,
      severity: 'INFO',
      details: { actor, configKey: entry.configKey, releaseChannel: entry.releaseChannel, version },
    });

    return Object.freeze(entry);
  }

  async getRemoteConfig(configKey: string, releaseChannel: ReleaseChannel = 'stable'): Promise<RemoteConfigEntry | null> {
    const stored = parseRemoteConfigRecord(await this.store.getItem(toConfigPk(releaseChannel, configKey), 'DEF'));
    if (stored) return stored;

    return (
      DEFAULT_REMOTE_CONFIGS.find((c) => c.configKey === configKey && c.releaseChannel === releaseChannel) ??
      DEFAULT_REMOTE_CONFIGS.find((c) => c.configKey === configKey && c.releaseChannel === 'stable') ??
      null
    );
  }

  async listRemoteConfigs(releaseChannel: ReleaseChannel = 'stable'): Promise<ReadonlyArray<RemoteConfigEntry>> {
    const map = new Map<string, RemoteConfigEntry>();
    for (const def of DEFAULT_REMOTE_CONFIGS) {
      if (def.releaseChannel === 'stable' || def.releaseChannel === releaseChannel) {
        map.set(def.configKey, def);
      }
    }

    const indexRecords = await this.store.queryByPk(CONFIG_INDEX_PK);
    const loaded = await Promise.all(
      indexRecords.map(async (row) => {
        const ch = String(row['releaseChannel'] ?? '');
        const key = String(row['configKey'] ?? '');
        if (ch !== 'stable' && ch !== releaseChannel) return null;
        return parseRemoteConfigRecord(await this.store.getItem(toConfigPk(ch, key), 'DEF'));
      }),
    );

    for (const entry of loaded) {
      if (!entry) continue;
      if (entry.releaseChannel === releaseChannel || !map.has(entry.configKey)) {
        map.set(entry.configKey, entry);
      }
    }

    return [...map.values()].sort((a, b) => a.configKey.localeCompare(b.configKey));
  }

  async evaluateFlag(flagKey: string, context: EvaluationContext = {}): Promise<EvaluatedFlagResult | null> {
    const flag = await this.getFlag(flagKey);
    if (!flag) return null;

    return evaluateFeatureFlag(flag, context);
  }

  async evaluateAndSignBundle(context: EvaluationContext = {}): Promise<SignedConfigBundle> {
    const channel: ReleaseChannel = context.releaseChannel ?? 'stable';
    const [allFlags, allConfigs] = await Promise.all([this.listFlags(), this.listRemoteConfigs(channel)]);

    const flags: Record<string, EvaluatedFlagResult> = {};
    for (const flag of allFlags) {
      flags[flag.flagKey] = evaluateFeatureFlag(flag, context);
    }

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

  async verifyBundle(bundle: SignedConfigBundle): Promise<BundleVerificationResult> {
    return verifySignedConfigBundle(bundle, this.cryptoProvider, this.config, this.nowEpochSec());
  }

  async listAuditTrail(entityKey: string): Promise<ReadonlyArray<FeatureFlagAuditEntry>> {
    const records = await this.store.queryByPk(toAuditPk(entityKey));
    const entries = records
      .map(parseAuditRecord)
      .filter((entry): entry is FeatureFlagAuditEntry => entry !== null);

    return entries.slice(-FEATURE_FLAG_LIMITS.maxAuditEntries).reverse();
  }
}
