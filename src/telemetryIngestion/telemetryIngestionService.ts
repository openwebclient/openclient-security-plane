import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import { TELEMETRY_AUDIT_EVENTS, TELEMETRY_LIMITS } from './constants.ts';
import {
  TELEMETRY_ERROR_CODES,
  TELEMETRY_INGESTION_SCHEMA_VERSION,
  type TelemetryBatchInput,
  type TelemetryBatchResult,
  type TelemetryQueueRecord,
  type TelemetrySchemaDefinition,
  type TelemetryWarehouseRecord,
} from './contracts.ts';
import { buildBatchAuditRecord, prepareTelemetryEvent } from './eventProcessor.ts';
import { isTelemetryBatchInput } from './guards.ts';
import type { TelemetrySchemaRegistry } from './schemaRegistry.ts';
import { TelemetryIngestionError } from './TelemetryIngestionError.ts';
import {
  claimEventIdempotencyReceipt,
  persistAuditRecord,
  persistQueueRecord,
  persistWarehouseRecord,
} from './telemetryStore.ts';

/**
 * Orchestrates batched telemetry ingestion: schema validation, PII scrubbing,
 * deterministic QoE sampling, atomic event-id idempotency, queue/warehouse persistence,
 * and structured audit emission.
 */
export class TelemetryIngestionService {
  private readonly store: DynamoDocumentStore;
  private readonly registry: TelemetrySchemaRegistry;
  private readonly nowEpochSec: () => number;
  private readonly emitAudit: (record: SecurityAuditRecord) => void;

  public constructor(
    store: DynamoDocumentStore,
    registry: TelemetrySchemaRegistry,
    nowEpochSec: () => number,
    emitAudit: (record: SecurityAuditRecord) => void,
  ) {
    this.store = store;
    this.registry = registry;
    this.nowEpochSec = nowEpochSec;
    this.emitAudit = emitAudit;
  }

  public async ingestBatch(rawInput: unknown): Promise<TelemetryBatchResult> {
    if (!isTelemetryBatchInput(rawInput)) {
      throw new TelemetryIngestionError({
        code: TELEMETRY_ERROR_CODES.INVALID_INPUT,
        message: 'Telemetry batch must include tenantId, batchId, and non-empty events.',
      });
    }
    if (rawInput.events.length > TELEMETRY_LIMITS.maxBatchSize) {
      throw new TelemetryIngestionError({
        code: TELEMETRY_ERROR_CODES.BATCH_TOO_LARGE,
        message: `Batch size ${rawInput.events.length} exceeds maximum ${TELEMETRY_LIMITS.maxBatchSize}.`,
      });
    }

    const validated = rawInput.events.map((event) => ({
      event,
      schema: this.registry.validateEvent(event),
    }));
    return this.persistValidatedBatch(rawInput, validated);
  }

  private async persistValidatedBatch(
    input: TelemetryBatchInput,
    validated: readonly {
      readonly event: TelemetryBatchInput['events'][number];
      readonly schema: TelemetrySchemaDefinition;
    }[],
  ): Promise<TelemetryBatchResult> {
    const nowSec = this.nowEpochSec();
    const nowIso = new Date(nowSec * 1_000).toISOString();
    const ttlEpochSec = nowSec + TELEMETRY_LIMITS.defaultTtlSeconds;
    const tenantId = input.tenantId.trim();
    const batchId = input.batchId.trim();

    const queuedRecords: TelemetryQueueRecord[] = [];
    const warehouseRecords: TelemetryWarehouseRecord[] = [];
    let duplicateCount = 0;
    let droppedSampledCount = 0;
    let scrubbedEventCount = 0;

    for (const { event, schema } of validated) {
      const prepared = prepareTelemetryEvent({
        tenantId,
        batchId,
        event,
        schemaChannel: schema.channel,
        nowIso,
        ...(input.piiScrub !== undefined ? { piiScrub: input.piiScrub } : {}),
        ...(input.qoeSampling !== undefined ? { qoeSampling: input.qoeSampling } : {}),
      });
      if (!prepared.sampled || !prepared.queueRecord || !prepared.warehouseRecord) {
        droppedSampledCount += 1;
        continue;
      }
      if (prepared.scrubbed) scrubbedEventCount += 1;

      const claimed = await claimEventIdempotencyReceipt(
        this.store,
        prepared.warehouseRecord,
        ttlEpochSec,
      );
      if (!claimed) {
        duplicateCount += 1;
        continue;
      }

      await persistQueueRecord(this.store, prepared.queueRecord, ttlEpochSec);
      await persistWarehouseRecord(this.store, prepared.warehouseRecord, ttlEpochSec);
      queuedRecords.push(prepared.queueRecord);
      warehouseRecords.push(prepared.warehouseRecord);
    }

    const auditRecord = buildBatchAuditRecord({
      tenantId,
      batchId,
      acceptedCount: warehouseRecords.length,
      duplicateCount,
      droppedSampledCount,
      scrubbedEventCount,
      recordedAt: nowIso,
    });

    await persistAuditRecord(this.store, auditRecord, ttlEpochSec);
    this.emitAudit({
      eventType: TELEMETRY_AUDIT_EVENTS.BATCH_INGESTED,
      timestamp: nowIso,
      correlationId: input.correlationId ?? batchId,
      severity: 'INFO',
      details: { tenantId, batchId, acceptedCount: auditRecord.acceptedCount, duplicateCount },
    });

    return {
      schemaVersion: TELEMETRY_INGESTION_SCHEMA_VERSION,
      tenantId,
      batchId,
      acceptedCount: warehouseRecords.length,
      duplicateCount,
      droppedSampledCount,
      queuedRecords,
      warehouseRecords,
      auditRecord,
    };
  }
}
