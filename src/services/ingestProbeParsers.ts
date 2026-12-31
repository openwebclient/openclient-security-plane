import {
  INGEST_PROBE_DECISIONS,
  INGEST_PROBE_ERROR_CODES,
  INGEST_PROBE_SCHEMA_VERSION,
  isIngestProbeRecord,
  type IngestError,
  type IngestProbePolicyViolation,
  type IngestProbeRecord,
} from '#contracts/index';
import { INGEST_INTAKE_PARTITION_PREFIX } from '#src/ingestIntake/index';
import {
  buildProbeIngestError,
  INGEST_PROBE_SORT_KEYS,
  type ParsedProbeExtraction,
} from '#src/ingestProbe/index';
import type { DynamoRecord } from '#src/storage/dynamoClient';

/** Converts an `IngestProbeRecord` into a DynamoDB single-table item under `INGEST_ASSET#`. */
export function toProbeDynamoRecord(record: IngestProbeRecord): DynamoRecord {
  return {
    pk: `${INGEST_INTAKE_PARTITION_PREFIX.ASSET}${record.tenantId}#${record.assetId}`,
    sk: INGEST_PROBE_SORT_KEYS.PROBE,
    record,
  };
}

/** Converts a probe policy failure into a DynamoDB DLQ item under `INGEST_ASSET#`. */
export function toProbeDlqDynamoRecord(
  tenantId: string,
  assetId: string,
  probeId: string,
  ingestError: IngestError,
): DynamoRecord {
  return {
    pk: `${INGEST_INTAKE_PARTITION_PREFIX.ASSET}${tenantId}#${assetId}`,
    sk: `${INGEST_PROBE_SORT_KEYS.DLQ_PREFIX}${probeId}`,
    ingestError,
  };
}

/** Parses a stored DynamoDB item into an `IngestProbeRecord` or returns `null`. */
export function parseIngestProbeRecord(item: DynamoRecord | null): IngestProbeRecord | null {
  if (!item) return null;
  const candidate = item['record'];

  return isIngestProbeRecord(candidate) ? candidate : null;
}

/** Builds a passed `IngestProbeRecord` for persistence. */
export function buildPassedProbeRecord(params: {
  readonly tenantId: string;
  readonly assetId: string;
  readonly extraction: ParsedProbeExtraction;
  readonly nowIso: string;
}): IngestProbeRecord {
  return {
    schemaVersion: INGEST_PROBE_SCHEMA_VERSION,
    probeId: params.extraction.probeResult.probeId,
    assetId: params.assetId,
    tenantId: params.tenantId,
    decision: INGEST_PROBE_DECISIONS.PASSED,
    probeResult: params.extraction.probeResult,
    hdr: params.extraction.hdr,
    ...(params.extraction.loudness !== undefined ? { loudness: params.extraction.loudness } : {}),
    violations: [],
    dlqRouted: false,
    probedAt: params.nowIso,
  };
}

/** Builds a failed `IngestProbeRecord` and corresponding `IngestError` for DLQ routing. */
export function buildFailedProbeRecord(params: {
  readonly tenantId: string;
  readonly assetId: string;
  readonly extraction: ParsedProbeExtraction;
  readonly violations: ReadonlyArray<IngestProbePolicyViolation>;
  readonly quarantine: boolean;
  readonly nowIso: string;
  readonly correlationId?: string;
}): { readonly record: IngestProbeRecord; readonly ingestError: IngestError } {
  const primaryCode = params.violations[0]?.code ?? INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION;
  const summaryMessage = params.violations.map((v) => v.message).join('; ');
  const ingestError = buildProbeIngestError({
    errorId: `err-${params.extraction.probeResult.probeId}`,
    code: primaryCode,
    message: summaryMessage,
    occurredAt: params.nowIso,
    stage: 'validation',
    assetId: params.assetId,
    correlationId: params.correlationId ?? params.assetId,
  });

  const record: IngestProbeRecord = {
    schemaVersion: INGEST_PROBE_SCHEMA_VERSION,
    probeId: params.extraction.probeResult.probeId,
    assetId: params.assetId,
    tenantId: params.tenantId,
    decision: params.quarantine ? INGEST_PROBE_DECISIONS.QUARANTINED : INGEST_PROBE_DECISIONS.REJECTED,
    probeResult: params.extraction.probeResult,
    hdr: params.extraction.hdr,
    ...(params.extraction.loudness !== undefined ? { loudness: params.extraction.loudness } : {}),
    violations: params.violations,
    dlqRouted: true,
    ingestError,
    probedAt: params.nowIso,
  };

  return { record, ingestError };
}
