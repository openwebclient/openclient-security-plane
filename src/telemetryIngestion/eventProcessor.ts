import {
  TELEMETRY_INGESTION_SCHEMA_VERSION,
  type PiiScrubConfig,
  type QoeSamplingConfig,
  type TelemetryChannel,
  type TelemetryEventInput,
  type TelemetryQueueRecord,
  type TelemetryWarehouseRecord,
} from './contracts.ts';
import { scrubTelemetryPayload } from './piiScrubber.ts';
import { evaluateQoeSample } from './qoeSampler.ts';

/** Prepared queue and warehouse artifacts for a sampled telemetry event. */
export interface PreparedTelemetryEvent {
  readonly sampled: boolean;
  readonly scrubbed: boolean;
  readonly queueRecord?: TelemetryQueueRecord;
  readonly warehouseRecord?: TelemetryWarehouseRecord;
}

/**
 * Evaluates QoE sampling, scrubs PII, and builds deterministic queue and warehouse
 * records for a validated telemetry event.
 */
export function prepareTelemetryEvent(params: {
  readonly tenantId: string;
  readonly batchId: string;
  readonly event: TelemetryEventInput;
  readonly schemaChannel: TelemetryChannel;
  readonly nowIso: string;
  readonly piiScrub?: PiiScrubConfig;
  readonly qoeSampling?: QoeSamplingConfig;
}): PreparedTelemetryEvent {
  const sampleDecision = evaluateQoeSample({
    tenantId: params.tenantId,
    event: params.event,
    schemaChannel: params.schemaChannel,
    ...(params.qoeSampling !== undefined ? { config: params.qoeSampling } : {}),
  });

  if (!sampleDecision.sampled) {
    return { sampled: false, scrubbed: false };
  }

  const scrubbed = scrubTelemetryPayload(params.event.payload, params.piiScrub);
  const queueRecord: TelemetryQueueRecord = {
    schemaVersion: TELEMETRY_INGESTION_SCHEMA_VERSION,
    tenantId: params.tenantId,
    batchId: params.batchId,
    enqueuedAt: params.nowIso,
    sampleRate: sampleDecision.sampleRate,
    event: {
      eventId: params.event.eventId,
      eventType: params.event.eventType,
      eventSchemaVersion: params.event.schemaVersion,
      channel: sampleDecision.channel,
      occurredAt: params.event.occurredAt,
      ...(params.event.sessionId !== undefined ? { sessionId: params.event.sessionId } : {}),
      payload: scrubbed.payload,
      scrubbedFields: scrubbed.scrubbedFields,
    },
  };

  const warehouseRecord: TelemetryWarehouseRecord = {
    schemaVersion: TELEMETRY_INGESTION_SCHEMA_VERSION,
    tenantId: params.tenantId,
    batchId: params.batchId,
    channel: queueRecord.event.channel,
    eventId: queueRecord.event.eventId,
    eventType: queueRecord.event.eventType,
    eventSchemaVersion: queueRecord.event.eventSchemaVersion,
    occurredAt: queueRecord.event.occurredAt,
    ingestedAt: params.nowIso,
    payload: queueRecord.event.payload,
    scrubbedFields: queueRecord.event.scrubbedFields,
  };

  return {
    sampled: true,
    scrubbed: scrubbed.scrubbedFields.length > 0,
    queueRecord,
    warehouseRecord,
  };
}

/** Builds a deterministic `TelemetryAuditRecord` for a processed batch. */
export function buildBatchAuditRecord(params: {
  readonly tenantId: string;
  readonly batchId: string;
  readonly acceptedCount: number;
  readonly duplicateCount: number;
  readonly droppedSampledCount: number;
  readonly scrubbedEventCount: number;
  readonly recordedAt: string;
}): {
  readonly schemaVersion: string;
  readonly tenantId: string;
  readonly batchId: string;
  readonly acceptedCount: number;
  readonly duplicateCount: number;
  readonly droppedSampledCount: number;
  readonly scrubbedEventCount: number;
  readonly recordedAt: string;
} {
  return {
    schemaVersion: TELEMETRY_INGESTION_SCHEMA_VERSION,
    tenantId: params.tenantId,
    batchId: params.batchId,
    acceptedCount: params.acceptedCount,
    duplicateCount: params.duplicateCount,
    droppedSampledCount: params.droppedSampledCount,
    scrubbedEventCount: params.scrubbedEventCount,
    recordedAt: params.recordedAt,
  };
}
