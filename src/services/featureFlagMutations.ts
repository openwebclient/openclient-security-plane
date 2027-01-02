import { SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import { MS_PER_SECOND } from '#src/constants/time';
import {
  FEATURE_FLAG_SCHEMA_VERSION,
  validateFeatureFlagInput,
  validateRemoteConfigInput,
  type FeatureFlagAuditAction,
  type FeatureFlagDefinition,
  type RemoteConfigEntry,
  type UpsertFeatureFlagInput,
  type UpsertRemoteConfigInput,
} from '#src/featureFlags/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import { CONFIG_INDEX_PK, FLAG_INDEX_PK, toConfigPk, toFlagPk } from './featureFlagParsers.ts';
import { appendFeatureAudit, loadFeatureFlag, loadRemoteConfig } from './featureFlagStore.ts';

/** Validates, versions, persists, and audits a feature flag upsert in DynamoDB. */
export async function persistFeatureFlagUpsert(
  store: DynamoDocumentStore,
  input: UpsertFeatureFlagInput,
  actor: string,
  now: number,
  emitAudit: (record: SecurityAuditRecord) => void,
): Promise<FeatureFlagDefinition> {
  const validated = validateFeatureFlagInput(input);
  const existing = await loadFeatureFlag(store, validated.flagKey);
  const version = existing ? existing.version + 1 : 1;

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

  await store.putItem({ pk: toFlagPk(definition.flagKey), sk: 'DEF', ...definition });
  await store.putItem({ pk: FLAG_INDEX_PK, sk: definition.flagKey, flagKey: definition.flagKey, version });

  const action: FeatureFlagAuditAction = existing ? 'UPDATED' : 'CREATED';
  await appendFeatureAudit(store, 'flag', definition.flagKey, action, actor, version, now, `${action} flag v${version}`);
  emitAudit({
    timestamp: new Date(now * MS_PER_SECOND).toISOString(),
    correlationId: `ff-${definition.flagKey}-v${version}`,
    eventType: SECURITY_AUDIT_EVENTS.FEATURE_FLAG_UPDATED,
    severity: 'INFO',
    details: { actor, flagKey: definition.flagKey, version, enabled: definition.enabled },
  });

  return Object.freeze(definition);
}

/** Validates, versions, persists, and audits a release-channel remote config upsert in DynamoDB. */
export async function persistRemoteConfigUpsert(
  store: DynamoDocumentStore,
  input: UpsertRemoteConfigInput,
  actor: string,
  now: number,
  emitAudit: (record: SecurityAuditRecord) => void,
): Promise<RemoteConfigEntry> {
  const validated = validateRemoteConfigInput(input);
  const existing = await loadRemoteConfig(store, validated.configKey, validated.releaseChannel);
  const version = existing ? existing.version + 1 : 1;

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

  await store.putItem({ pk: toConfigPk(entry.releaseChannel, entry.configKey), sk: 'DEF', ...entry });
  await store.putItem({
    pk: CONFIG_INDEX_PK,
    sk: `${entry.releaseChannel}#${entry.configKey}`,
    configKey: entry.configKey,
    releaseChannel: entry.releaseChannel,
    version,
  });

  const action: FeatureFlagAuditAction = existing ? 'UPDATED' : 'CREATED';
  await appendFeatureAudit(store, 'config', entry.configKey, action, actor, version, now, `${action} ${entry.releaseChannel} v${version}`);
  emitAudit({
    timestamp: new Date(now * MS_PER_SECOND).toISOString(),
    correlationId: `rc-${entry.releaseChannel}-${entry.configKey}-v${version}`,
    eventType: SECURITY_AUDIT_EVENTS.REMOTE_CONFIG_UPDATED,
    severity: 'INFO',
    details: { actor, configKey: entry.configKey, releaseChannel: entry.releaseChannel, version },
  });

  return Object.freeze(entry);
}
