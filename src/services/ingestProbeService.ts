import {
  INGEST_INTAKE_STATUSES,
  INGEST_PROBE_ERROR_CODES,
  INGEST_PROBE_SCHEMA_VERSION,
  isIngestProbeValidateInput,
  type IngestManifestRecord,
  type IngestProbePolicy,
  type IngestProbePolicyViolation,
  type IngestProbeRecord,
  type IngestProbeValidateResult,
} from '#contracts/index';
import { SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import { MS_PER_SECOND } from '#src/constants/time';
import { INGEST_INTAKE_PARTITION_PREFIX } from '#src/ingestIntake/index';
import {
  DEFAULT_INGEST_PROBE_POLICY,
  INGEST_PROBE_SORT_KEYS,
  IngestProbeError,
  parseFfprobeOutput,
  resolveIngestProbePolicy,
  validateProbeAgainstPolicy,
  type ParsedProbeExtraction,
} from '#src/ingestProbe/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import { loadIngestManifest } from './ingestIntakeMutations.ts';
import { toManifestDynamoRecord } from './ingestIntakeParsers.ts';
import {
  buildFailedProbeRecord,
  buildPassedProbeRecord,
  parseIngestProbeRecord,
  toProbeDlqDynamoRecord,
  toProbeDynamoRecord,
} from './ingestProbeParsers.ts';

/**
 * Media probe and policy validation service enforcing ffprobe extraction,
 * container/codec/bitrate/loudness/caption policy checks, and fail-closed quarantine/DLQ routing.
 */
export class IngestProbeService {
  private readonly store: DynamoDocumentStore;
  private readonly nowEpochSec: () => number;
  private readonly emitAudit: (record: SecurityAuditRecord) => void;
  private readonly defaultPolicy: IngestProbePolicy;

  constructor(
    store: DynamoDocumentStore,
    nowEpochSec: () => number,
    emitAudit: (record: SecurityAuditRecord) => void,
    defaultPolicy: IngestProbePolicy = DEFAULT_INGEST_PROBE_POLICY,
  ) {
    this.store = store;
    this.nowEpochSec = nowEpochSec;
    this.emitAudit = emitAudit;
    this.defaultPolicy = defaultPolicy;
  }

  async probeAndValidate(rawInput: unknown): Promise<IngestProbeValidateResult> {
    if (!isIngestProbeValidateInput(rawInput)) {
      throw new IngestProbeError({
        code: INGEST_PROBE_ERROR_CODES.INVALID_INPUT,
        message: 'Probe validate payload must include tenantId, assetId, and ffprobeOutput.',
      });
    }

    const tenantId = rawInput.tenantId.trim();
    const assetId = rawInput.assetId.trim();
    const manifest = await loadIngestManifest(this.store, tenantId, assetId);
    if (!manifest) {
      throw new IngestProbeError({ code: INGEST_PROBE_ERROR_CODES.ASSET_NOT_FOUND, message: `Ingestion asset "${assetId}" not found for tenant "${tenantId}".` });
    }

    if (manifest.status === INGEST_INTAKE_STATUSES.PENDING_UPLOAD || manifest.status === INGEST_INTAKE_STATUSES.QUARANTINED) {
      throw new IngestProbeError({ code: INGEST_PROBE_ERROR_CODES.ASSET_NOT_READY, message: `Ingestion asset "${assetId}" is in status "${manifest.status}" and cannot be probed.` });
    }

    const nowIso = new Date(this.nowEpochSec() * MS_PER_SECOND).toISOString();
    const extraction = parseFfprobeOutput(rawInput.ffprobeOutput, assetId, nowIso, rawInput.loudness);
    const policy = rawInput.policy ? resolveIngestProbePolicy(rawInput.policy) : this.defaultPolicy;
    const violations = validateProbeAgainstPolicy(extraction, policy);

    if (violations.length > 0) {
      return this.handlePolicyFailure(manifest, extraction, policy, violations, nowIso, rawInput.correlationId);
    }

    const record = buildPassedProbeRecord({ tenantId, assetId, extraction, nowIso });
    const updatedManifest: IngestManifestRecord = { ...manifest, status: INGEST_INTAKE_STATUSES.READY, updatedAt: nowIso };
    await this.store.putItem(toProbeDynamoRecord(record));
    await this.store.putItem(toManifestDynamoRecord(updatedManifest));

    this.emitAudit({
      eventType: SECURITY_AUDIT_EVENTS.INGEST_PROBE_PASSED,
      timestamp: nowIso,
      correlationId: rawInput.correlationId ?? assetId,
      severity: 'INFO',
      details: { tenantId, assetId, probeId: record.probeId, containerFormat: extraction.probeResult.containerFormat },
    });

    return { schemaVersion: INGEST_PROBE_SCHEMA_VERSION, record, manifest: updatedManifest, passed: true, quarantined: false };
  }

  async getProbeRecord(tenantId: string, assetId: string): Promise<IngestProbeRecord | null> {
    const pk = `${INGEST_INTAKE_PARTITION_PREFIX.ASSET}${tenantId.trim()}#${assetId.trim()}`;

    return parseIngestProbeRecord(await this.store.getItem(pk, INGEST_PROBE_SORT_KEYS.PROBE, true));
  }

  private async handlePolicyFailure(
    manifest: IngestManifestRecord,
    extraction: ParsedProbeExtraction,
    policy: IngestProbePolicy,
    violations: ReadonlyArray<IngestProbePolicyViolation>,
    nowIso: string,
    correlationId?: string,
  ): Promise<never> {
    const quarantine = policy.quarantineOnPolicyViolation;
    const { record, ingestError } = buildFailedProbeRecord({
      tenantId: manifest.tenantId,
      assetId: manifest.assetId,
      extraction,
      violations,
      quarantine,
      nowIso,
      ...(correlationId !== undefined ? { correlationId } : {}),
    });

    await this.store.putItem(toProbeDynamoRecord(record));
    await this.store.putItem(toProbeDlqDynamoRecord(manifest.tenantId, manifest.assetId, record.probeId, ingestError));
    if (quarantine) {
      await this.store.putItem(toManifestDynamoRecord({ ...manifest, status: INGEST_INTAKE_STATUSES.QUARANTINED, updatedAt: nowIso }));
    }

    this.emitAudit({
      eventType: quarantine ? SECURITY_AUDIT_EVENTS.INGEST_PROBE_QUARANTINED : SECURITY_AUDIT_EVENTS.INGEST_PROBE_REJECTED,
      timestamp: nowIso,
      correlationId: correlationId ?? manifest.assetId,
      severity: 'WARN',
      details: { tenantId: manifest.tenantId, assetId: manifest.assetId, probeId: record.probeId, violationCount: violations.length, primaryCode: ingestError.code },
    });

    throw new IngestProbeError({
      code: violations[0]?.code ?? INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION,
      message: ingestError.message,
      stage: 'validation',
      ingestError,
      violations,
    });
  }
}
