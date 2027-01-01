import { INGEST_INTAKE_STATUSES, isTranscodeJob, type TranscodeJob } from '#contracts/index';
import { SECURITY_AUDIT_SEVERITIES } from '#src/constants/index';
import { INGEST_INTAKE_PARTITION_PREFIX } from '#src/ingestIntake/index';
import { loadIngestManifest } from '#src/services/ingestIntakeMutations';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import {
  INGEST_TRANSCODE_AUDIT_EVENTS,
  INGEST_TRANSCODE_SORT_KEYS,
} from './constants.ts';
import {
  TRANSCODE_ERROR_CODES,
  type TranscodeFanoutResult,
} from './contracts.ts';
import { buildTranscodeFanoutPlan, deterministicId } from './fanoutPlanner.ts';
import { isTranscodeFanoutInput } from './guards.ts';
import { IngestTranscodeError, buildTranscodeIngestError } from './IngestTranscodeError.ts';

/**
 * Transcode and packaging fan-out service generating per-title CMAF/fMP4 HLS+DASH ladders,
 * audio/subtitle track plans, DRM hooks, and deterministic audit records.
 */
export class IngestTranscodeService {
  private readonly store: DynamoDocumentStore;
  private readonly nowEpochSec: () => number;
  private readonly emitAudit: (record: SecurityAuditRecord) => void;

  public constructor(
    store: DynamoDocumentStore,
    nowEpochSec: () => number,
    emitAudit: (record: SecurityAuditRecord) => void,
  ) {
    this.store = store;
    this.nowEpochSec = nowEpochSec;
    this.emitAudit = emitAudit;
  }

  public async planAndPersistFanout(rawInput: unknown): Promise<TranscodeFanoutResult> {
    if (!isTranscodeFanoutInput(rawInput)) {
      throw new IngestTranscodeError({
        code: TRANSCODE_ERROR_CODES.INVALID_INPUT,
        message: 'Transcode fanout payload must include tenantId, assetId, and probeResult.',
      });
    }

    const tenantId = rawInput.tenantId.trim();
    const assetId = rawInput.assetId.trim();
    const nowIso = new Date(this.nowEpochSec() * 1_000).toISOString();

    const manifest = await loadIngestManifest(this.store, tenantId, assetId);
    if (!manifest) {
      throw new IngestTranscodeError({
        code: TRANSCODE_ERROR_CODES.ASSET_NOT_FOUND,
        message: `Ingestion asset "${assetId}" not found for tenant "${tenantId}".`,
      });
    }

    if (manifest.status !== INGEST_INTAKE_STATUSES.READY) {
      throw new IngestTranscodeError({
        code: TRANSCODE_ERROR_CODES.ASSET_NOT_READY,
        message: `Ingestion asset "${assetId}" is in status "${manifest.status}" and must be ready before transcoding.`,
      });
    }

    const result = buildTranscodeFanoutPlan(rawInput, tenantId, assetId, nowIso);
    const pk = `${INGEST_INTAKE_PARTITION_PREFIX.ASSET}${tenantId}#${assetId}`;
    await this.persistArtifacts(pk, result, nowIso, rawInput.correlationId);

    this.emitAudit({
      eventType: INGEST_TRANSCODE_AUDIT_EVENTS.FANOUT_PLANNED,
      timestamp: nowIso,
      correlationId: rawInput.correlationId ?? assetId,
      severity: SECURITY_AUDIT_SEVERITIES.INFO,
      details: {
        tenantId,
        assetId,
        jobId: result.job.jobId,
        format: result.packagingProfile.format,
        selectedRungs: result.auditDecision.selectedRungIds.length,
      },
    });

    return result;
  }

  public async getJob(tenantId: string, assetId: string, jobId: string): Promise<TranscodeJob | null> {
    const pk = `${INGEST_INTAKE_PARTITION_PREFIX.ASSET}${tenantId.trim()}#${assetId.trim()}`;
    const record = await this.store.getItem(pk, `${INGEST_TRANSCODE_SORT_KEYS.JOB_PREFIX}${jobId.trim()}`, true);
    if (!record) return null;

    const candidate: Record<string, unknown> = {
      schemaVersion: String(record['schemaVersion']),
      jobId: String(record['jobId']),
      assetId: String(record['assetId']),
      probeId: String(record['probeId']),
      status: record['status'],
      outputPrefixUri: String(record['outputPrefixUri']),
      renditions: record['renditions'],
      priority: Number(record['priority']),
      createdAt: String(record['createdAt']),
      ...(record['updatedAt'] !== undefined ? { updatedAt: String(record['updatedAt']) } : {}),
    };
    if (!isTranscodeJob(candidate)) {
      return null;
    }

    return candidate;
  }

  private async persistArtifacts(
    pk: string,
    result: TranscodeFanoutResult,
    nowIso: string,
    correlationId?: string,
  ): Promise<void> {
    try {
      await this.store.putItem({ pk, sk: `${INGEST_TRANSCODE_SORT_KEYS.JOB_PREFIX}${result.job.jobId}`, ...result.job });
      await this.store.putItem({ pk, sk: `${INGEST_TRANSCODE_SORT_KEYS.PROFILE_PREFIX}${result.packagingProfile.profileId}`, ...result.packagingProfile });
      await this.store.putItem({ pk, sk: `${INGEST_TRANSCODE_SORT_KEYS.MANIFEST_PREFIX}${result.publishedManifest.manifestId}`, ...result.publishedManifest });
      await this.store.putItem({ pk, sk: `${INGEST_TRANSCODE_SORT_KEYS.AUDIT_PREFIX}${result.job.jobId}`, ...result.auditDecision });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Persistence error';
      const ingestError = buildTranscodeIngestError({
        errorId: deterministicId('err', `${result.job.jobId}:${nowIso}`),
        code: TRANSCODE_ERROR_CODES.PERSISTENCE_FAILED,
        message,
        occurredAt: nowIso,
        assetId: result.job.assetId,
        jobId: result.job.jobId,
        ...(correlationId !== undefined ? { correlationId } : {}),
        retryable: true,
      });
      throw new IngestTranscodeError({
        code: TRANSCODE_ERROR_CODES.PERSISTENCE_FAILED,
        message,
        retryable: true,
        ingestError,
      });
    }
  }
}
