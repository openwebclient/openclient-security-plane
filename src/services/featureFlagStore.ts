import crypto from 'node:crypto';
import {
  DEFAULT_FEATURE_FLAGS,
  DEFAULT_REMOTE_CONFIGS,
  FEATURE_FLAG_LIMITS,
  type FeatureFlagAuditAction,
  type FeatureFlagAuditEntry,
  type FeatureFlagDefinition,
  type ReleaseChannel,
  type RemoteConfigEntry,
} from '#src/featureFlags/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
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

/** Appends an immutable audit trail entry to the `FEATURE_AUDIT#<entityKey>` DynamoDB partition. */
export async function appendFeatureAudit(
  store: DynamoDocumentStore,
  entityType: 'flag' | 'config',
  entityKey: string,
  action: FeatureFlagAuditAction,
  actor: string,
  version: number,
  timestampEpochSec: number,
  summary: string,
): Promise<void> {
  const auditId = crypto.randomUUID();
  const sk = `${String(timestampEpochSec).padStart(12, '0')}#${auditId}`;

  await store.putItem({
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

/** Loads a stored feature flag or falls back to built-in cold-start defaults. */
export async function loadFeatureFlag(store: DynamoDocumentStore, flagKey: string): Promise<FeatureFlagDefinition | null> {
  const stored = parseFlagRecord(await store.getItem(toFlagPk(flagKey), 'DEF'));
  if (stored) return stored;

  return DEFAULT_FEATURE_FLAGS.find((f) => f.flagKey === flagKey) ?? null;
}

/** Lists all stored feature flags merged with built-in defaults, sorted by `flagKey`. */
export async function listAllFeatureFlags(store: DynamoDocumentStore): Promise<ReadonlyArray<FeatureFlagDefinition>> {
  const map = new Map<string, FeatureFlagDefinition>();
  for (const def of DEFAULT_FEATURE_FLAGS) map.set(def.flagKey, def);

  const indexRecords = await store.queryByPk(FLAG_INDEX_PK);
  const loaded = await Promise.all(
    indexRecords.map(async (row) => parseFlagRecord(await store.getItem(toFlagPk(String(row['flagKey'] ?? row.sk)), 'DEF'))),
  );
  for (const flag of loaded) {
    if (flag) map.set(flag.flagKey, flag);
  }

  return [...map.values()].sort((a, b) => a.flagKey.localeCompare(b.flagKey));
}

/** Loads a release-channel remote config entry or falls back to `stable` / built-in defaults. */
export async function loadRemoteConfig(
  store: DynamoDocumentStore,
  configKey: string,
  releaseChannel: ReleaseChannel = 'stable',
): Promise<RemoteConfigEntry | null> {
  const stored = parseRemoteConfigRecord(await store.getItem(toConfigPk(releaseChannel, configKey), 'DEF'));
  if (stored) return stored;

  return (
    DEFAULT_REMOTE_CONFIGS.find((c) => c.configKey === configKey && c.releaseChannel === releaseChannel) ??
    DEFAULT_REMOTE_CONFIGS.find((c) => c.configKey === configKey && c.releaseChannel === 'stable') ??
    null
  );
}

/** Lists all remote configs for a release channel merged with `stable` defaults, sorted by `configKey`. */
export async function listAllRemoteConfigs(
  store: DynamoDocumentStore,
  releaseChannel: ReleaseChannel = 'stable',
): Promise<ReadonlyArray<RemoteConfigEntry>> {
  const map = new Map<string, RemoteConfigEntry>();
  for (const def of DEFAULT_REMOTE_CONFIGS) {
    if (def.releaseChannel === 'stable' || def.releaseChannel === releaseChannel) {
      map.set(def.configKey, def);
    }
  }

  const indexRecords = await store.queryByPk(CONFIG_INDEX_PK);
  const loaded = await Promise.all(
    indexRecords.map(async (row) => {
      const ch = String(row['releaseChannel'] ?? '');
      const key = String(row['configKey'] ?? '');
      if (ch !== 'stable' && ch !== releaseChannel) return null;

      return parseRemoteConfigRecord(await store.getItem(toConfigPk(ch, key), 'DEF'));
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

/** Queries the bounded immutable audit trail for a flag or remote config, newest-first. */
export async function queryFeatureAuditTrail(
  store: DynamoDocumentStore,
  entityKey: string,
): Promise<ReadonlyArray<FeatureFlagAuditEntry>> {
  const records = await store.queryByPk(toAuditPk(entityKey));
  const entries = records
    .map(parseAuditRecord)
    .filter((entry): entry is FeatureFlagAuditEntry => entry !== null);

  return entries.slice(-FEATURE_FLAG_LIMITS.maxAuditEntries).reverse();
}
