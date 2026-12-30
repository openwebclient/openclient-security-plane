import { PARTITION_PREFIXES } from '#src/constants/security';
import {
  FEATURE_FLAG_SCHEMA_VERSION,
  isValidReleaseChannel,
  isValidValueType,
  type FeatureFlagAuditAction,
  type FeatureFlagAuditEntry,
  type FeatureFlagDefinition,
  type FeatureFlagValue,
  type RemoteConfigEntry,
  type RolloutRule,
} from '#src/featureFlags/index';
import type { DynamoRecord } from '#src/storage/dynamoClient';

export const FLAG_INDEX_PK = `${PARTITION_PREFIXES.FEATURE_FLAG}_INDEX`;
export const CONFIG_INDEX_PK = `${PARTITION_PREFIXES.REMOTE_CONFIG}_INDEX`;

export function toFlagPk(flagKey: string): string {
  return `${PARTITION_PREFIXES.FEATURE_FLAG}${flagKey}`;
}

export function toConfigPk(channel: string, configKey: string): string {
  return `${PARTITION_PREFIXES.REMOTE_CONFIG}${channel}#${configKey}`;
}

export function toAuditPk(entityKey: string): string {
  return `${PARTITION_PREFIXES.FEATURE_AUDIT}${entityKey}`;
}

export function parseFlagRecord(record: DynamoRecord | null): FeatureFlagDefinition | null {
  if (!record) return null;
  const flagKey = record['flagKey'];
  const valueType = record['valueType'];
  const defaultValue = record['defaultValue'];
  const enabled = record['enabled'];

  const version = record['version'];
  const updatedAtEpochSec = record['updatedAtEpochSec'];
  const updatedBy = record['updatedBy'];

  if (
    typeof flagKey !== 'string' ||
    !isValidValueType(valueType) ||
    defaultValue === undefined ||
    typeof enabled !== 'boolean' ||
    typeof version !== 'number' ||
    typeof updatedAtEpochSec !== 'number' ||
    typeof updatedBy !== 'string'
  ) {
    return null;
  }

  const rules = Array.isArray(record['rules']) ? (record['rules'] as ReadonlyArray<RolloutRule>) : [];
  const description = typeof record['description'] === 'string' ? record['description'] : undefined;
  const rawChannelDefaults = record['channelDefaults'];
  const channelDefaults =
    rawChannelDefaults && typeof rawChannelDefaults === 'object' && !Array.isArray(rawChannelDefaults)
      ? (rawChannelDefaults as FeatureFlagDefinition['channelDefaults'])
      : undefined;

  return {
    schemaVersion: FEATURE_FLAG_SCHEMA_VERSION,
    flagKey,
    valueType,
    defaultValue: defaultValue as FeatureFlagValue,
    ...(description !== undefined ? { description } : {}),
    enabled,
    rules,
    ...(channelDefaults !== undefined ? { channelDefaults } : {}),
    version,
    updatedAtEpochSec,
    updatedBy,
  };
}

export function parseRemoteConfigRecord(record: DynamoRecord | null): RemoteConfigEntry | null {
  if (!record) return null;
  const configKey = record['configKey'];
  const namespace = record['namespace'];
  const releaseChannel = record['releaseChannel'];
  const payload = record['payload'];

  const version = record['version'];
  const updatedAtEpochSec = record['updatedAtEpochSec'];
  const updatedBy = record['updatedBy'];

  if (
    typeof configKey !== 'string' ||
    typeof namespace !== 'string' ||
    !isValidReleaseChannel(releaseChannel) ||
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload) ||
    typeof version !== 'number' ||
    typeof updatedAtEpochSec !== 'number' ||
    typeof updatedBy !== 'string'
  ) {
    return null;
  }

  return {
    schemaVersion: FEATURE_FLAG_SCHEMA_VERSION,
    configKey,
    namespace,
    releaseChannel,
    payload: payload as Readonly<Record<string, unknown>>,
    version,
    updatedAtEpochSec,
    updatedBy,
  };
}

export function parseAuditRecord(record: DynamoRecord): FeatureFlagAuditEntry | null {
  const auditId = record['auditId'];
  const entityType = record['entityType'];
  const entityKey = record['entityKey'];
  const action = record['action'];

  const actor = record['actor'];
  const version = record['version'];
  const timestampEpochSec = record['timestampEpochSec'];
  const summary = record['summary'];

  if (
    typeof auditId !== 'string' ||
    (entityType !== 'flag' && entityType !== 'config') ||
    typeof entityKey !== 'string' ||
    typeof action !== 'string' ||
    typeof actor !== 'string' ||
    typeof version !== 'number' ||
    typeof timestampEpochSec !== 'number' ||
    typeof summary !== 'string'
  ) {
    return null;
  }

  return {
    auditId,
    entityType,
    entityKey,
    action: action as FeatureFlagAuditAction,
    actor,
    version,
    timestampEpochSec,
    summary,
  };
}
