import { DynamoConditionalCheckError, type DynamoDocumentStore } from '#src/storage/dynamoClient';
import { TELEMETRY_KEYS } from './constants.ts';
import {
  TELEMETRY_CHANNELS,
  type TelemetryAuditRecord,
  type TelemetryChannel,
  type TelemetryQueueRecord,
  type TelemetryWarehouseRecord,
} from './contracts.ts';
import { isPlainObject } from './guards.ts';

/** Builds the DynamoDB partition key for a tenant's telemetry records. */
export function toTelemetryPk(tenantId: string): string {
  return `${TELEMETRY_KEYS.TENANT_PARTITION_PREFIX}${tenantId}`;
}

/**
 * Claims an atomic `eventId` idempotency receipt. Returns `true` if newly claimed,
 * or `false` if this `eventId` was already processed for the tenant.
 */
export async function claimEventIdempotencyReceipt(
  store: DynamoDocumentStore,
  record: TelemetryWarehouseRecord,
  ttlEpochSec: number,
): Promise<boolean> {
  const pk = toTelemetryPk(record.tenantId);
  const sk = `${TELEMETRY_KEYS.EVENT_RECEIPT_PREFIX}${record.eventId}`;

  try {
    await store.putItem(
      {
        pk,
        sk,
        ttl: ttlEpochSec,
        eventId: record.eventId,
        batchId: record.batchId,
        channel: record.channel,
      },
      { ifNotExists: true },
    );
    return true;
  } catch (error) {
    if (error instanceof DynamoConditionalCheckError) {
      return false;
    }
    throw error;
  }
}

/** Persists a queued telemetry event record. */
export async function persistQueueRecord(
  store: DynamoDocumentStore,
  record: TelemetryQueueRecord,
  ttlEpochSec: number,
): Promise<void> {
  await store.putItem({
    pk: toTelemetryPk(record.tenantId),
    sk: `${TELEMETRY_KEYS.QUEUE_PREFIX}${record.batchId}#${record.event.eventId}`,
    ttl: ttlEpochSec,
    ...record,
  });
}

/** Persists a warehouse telemetry event record. */
export async function persistWarehouseRecord(
  store: DynamoDocumentStore,
  record: TelemetryWarehouseRecord,
  ttlEpochSec: number,
): Promise<void> {
  await store.putItem({
    pk: toTelemetryPk(record.tenantId),
    sk: `${TELEMETRY_KEYS.WAREHOUSE_PREFIX}${record.channel}#${record.eventId}`,
    ttl: ttlEpochSec,
    ...record,
  });
}

/** Persists a batch audit record. */
export async function persistAuditRecord(
  store: DynamoDocumentStore,
  record: TelemetryAuditRecord,
  ttlEpochSec: number,
): Promise<void> {
  await store.putItem({
    pk: toTelemetryPk(record.tenantId),
    sk: `${TELEMETRY_KEYS.AUDIT_PREFIX}${record.batchId}`,
    ttl: ttlEpochSec,
    ...record,
  });
}

/** Queries persisted warehouse records for a tenant, optionally filtered by channel. */
export async function listWarehouseRecords(
  store: DynamoDocumentStore,
  tenantId: string,
  channel?: TelemetryChannel,
): Promise<readonly TelemetryWarehouseRecord[]> {
  const prefix = channel
    ? `${TELEMETRY_KEYS.WAREHOUSE_PREFIX}${channel}#`
    : TELEMETRY_KEYS.WAREHOUSE_PREFIX;
  const rows = await store.queryByPk(toTelemetryPk(tenantId), prefix);

  return rows
    .map((row): TelemetryWarehouseRecord => {
      const rowChannel: TelemetryChannel =
        row['channel'] === TELEMETRY_CHANNELS.QOE
          ? TELEMETRY_CHANNELS.QOE
          : TELEMETRY_CHANNELS.STANDARD;
      return {
        schemaVersion: String(row['schemaVersion'] ?? ''),
        tenantId: String(row['tenantId'] ?? ''),
        batchId: String(row['batchId'] ?? ''),
        channel: rowChannel,
        eventId: String(row['eventId'] ?? ''),
        eventType: String(row['eventType'] ?? ''),
        eventSchemaVersion: String(row['eventSchemaVersion'] ?? ''),
        occurredAt: String(row['occurredAt'] ?? ''),
        ingestedAt: String(row['ingestedAt'] ?? ''),
        payload: isPlainObject(row['payload']) ? row['payload'] : {},
        scrubbedFields: Array.isArray(row['scrubbedFields'])
          ? row['scrubbedFields'].map((item) => String(item))
          : [],
      };
    })
    .sort((a, b) => a.eventId.localeCompare(b.eventId));
}
