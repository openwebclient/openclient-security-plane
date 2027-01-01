import { createHash } from 'node:crypto';
import { INGEST_INTAKE_STATUSES } from '#contracts/index';
import { INGEST_INTAKE_PARTITION_PREFIX } from '#src/ingestIntake/index';
import { loadIngestManifest } from '#src/services/ingestIntakeMutations';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import {
  INGEST_TRICKPLAY_SUBTITLES_AUDIT_EVENTS,
  INGEST_TRICKPLAY_SUBTITLES_SORT_KEYS,
} from './constants.ts';
import {
  INGEST_TRICKPLAY_SUBTITLES_SCHEMA_VERSION,
  TRICKPLAY_MODES,
  TRICKPLAY_SUBTITLE_ERROR_CODES,
  type TrickplayArtifact,
  type TrickplaySubtitlesInput,
  type TrickplaySubtitlesResult,
} from './contracts.ts';
import { isTrickplaySubtitlesInput } from './guards.ts';
import {
  buildTrickplayIngestError,
  IngestTrickplaySubtitlesError,
} from './IngestTrickplaySubtitlesError.ts';
import { normalizeSubtitleTracks } from './subtitleNormalizer.ts';
import { buildTrickplayArtifact } from './trickplayWorker.ts';

function deterministicId(prefix: string, seed: string): string {
  return `${prefix}-${createHash('sha256').update(seed).digest('hex').slice(0, 16)}`;
}

/** Builds a deterministic trickplay + subtitle ingestion result without side effects. */
export function buildTrickplaySubtitlesPlan(
  input: TrickplaySubtitlesInput,
  tenantId: string,
  assetId: string,
  nowIso: string,
): TrickplaySubtitlesResult {
  const mode = input.mode ?? TRICKPLAY_MODES.CI;
  const outputPrefixUri = input.outputPrefixUri ?? `s3://ingest-packaged/${tenantId}/${assetId}`;
  const seed = `${tenantId}:${assetId}:${input.probeResult.probeId}:${mode}:${input.trickplay?.outputFormat ?? 'both'}`;
  const jobId = deterministicId('tpjob', seed);
  const artifactId = deterministicId('tpart', seed);

  const trickplay = buildTrickplayArtifact({
    artifactId,
    assetId,
    probeId: input.probeResult.probeId,
    durationMs: input.probeResult.durationMs,
    outputPrefixUri,
    ...(input.trickplay !== undefined ? { config: input.trickplay } : {}),
    createdAt: nowIso,
  });

  const subtitles = normalizeSubtitleTracks(input.subtitles ?? [], outputPrefixUri);

  return {
    schemaVersion: INGEST_TRICKPLAY_SUBTITLES_SCHEMA_VERSION,
    jobId,
    assetId,
    trickplay,
    subtitles,
    auditRecord: {
      schemaVersion: INGEST_TRICKPLAY_SUBTITLES_SCHEMA_VERSION,
      assetId,
      probeId: input.probeResult.probeId,
      mode,
      outputFormat: trickplay.outputFormat,
      trickplayFrameCount: trickplay.frameCount,
      subtitleTrackIds: subtitles.map((sub) => sub.trackId),
      languageTags: subtitles.map((sub) => sub.bcp47Tag),
      decidedAt: nowIso,
    },
  };
}

/**
 * Trickplay and subtitle ingestion worker service generating BIF/WebVTT thumbnail tracks,
 * normalizing ASS/SSA/SRT/WebVTT subtitles with BCP-47 tags, and persisting audit records.
 */
export class IngestTrickplaySubtitlesService {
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

  public async processAndPersist(rawInput: unknown): Promise<TrickplaySubtitlesResult> {
    if (!isTrickplaySubtitlesInput(rawInput)) {
      throw new IngestTrickplaySubtitlesError({
        code: TRICKPLAY_SUBTITLE_ERROR_CODES.INVALID_INPUT,
        message: 'Trickplay/subtitle payload must include tenantId, assetId, and valid probeResult.',
      });
    }

    const tenantId = rawInput.tenantId.trim();
    const assetId = rawInput.assetId.trim();
    const nowIso = new Date(this.nowEpochSec() * 1_000).toISOString();

    const manifest = await loadIngestManifest(this.store, tenantId, assetId);
    if (!manifest) {
      throw new IngestTrickplaySubtitlesError({
        code: TRICKPLAY_SUBTITLE_ERROR_CODES.ASSET_NOT_FOUND,
        message: `Ingestion asset "${assetId}" not found for tenant "${tenantId}".`,
      });
    }

    if (manifest.status !== INGEST_INTAKE_STATUSES.READY) {
      throw new IngestTrickplaySubtitlesError({
        code: TRICKPLAY_SUBTITLE_ERROR_CODES.ASSET_NOT_READY,
        message: `Ingestion asset "${assetId}" is in status "${manifest.status}" and must be ready before trickplay/subtitle ingestion.`,
      });
    }

    const result = buildTrickplaySubtitlesPlan(rawInput, tenantId, assetId, nowIso);
    const pk = `${INGEST_INTAKE_PARTITION_PREFIX.ASSET}${tenantId}#${assetId}`;
    await this.persistArtifacts(pk, result, nowIso, rawInput.correlationId);

    this.emitAudit({
      eventType: INGEST_TRICKPLAY_SUBTITLES_AUDIT_EVENTS.WORKER_COMPLETED,
      timestamp: nowIso,
      correlationId: rawInput.correlationId ?? assetId,
      severity: 'INFO',
      details: {
        tenantId,
        assetId,
        jobId: result.jobId,
        frameCount: result.trickplay.frameCount,
        subtitleCount: result.subtitles.length,
        languageTags: result.auditRecord.languageTags,
      },
    });

    return result;
  }

  public async getTrickplayArtifact(
    tenantId: string,
    assetId: string,
    artifactId: string,
  ): Promise<TrickplayArtifact | null> {
    const pk = `${INGEST_INTAKE_PARTITION_PREFIX.ASSET}${tenantId.trim()}#${assetId.trim()}`;
    const record = await this.store.getItem(
      pk,
      `${INGEST_TRICKPLAY_SUBTITLES_SORT_KEYS.TRICKPLAY_PREFIX}${artifactId.trim()}`,
      true,
    );
    if (!record) return null;

    return {
      schemaVersion: String(record['schemaVersion']),
      artifactId: String(record['artifactId']),
      assetId: String(record['assetId']),
      probeId: String(record['probeId']),
      outputFormat: record['outputFormat'] as TrickplayArtifact['outputFormat'],
      intervalSeconds: Number(record['intervalSeconds']),
      tileWidth: Number(record['tileWidth']),
      tileHeight: Number(record['tileHeight']),
      tileColumns: Number(record['tileColumns']),
      tileRows: Number(record['tileRows']),
      frameCount: Number(record['frameCount']),
      spriteSheetCount: Number(record['spriteSheetCount']),
      ...(typeof record['bifUri'] === 'string' ? { bifUri: record['bifUri'] } : {}),
      ...(typeof record['bifHeaderHex'] === 'string'
        ? { bifHeaderHex: record['bifHeaderHex'] }
        : {}),
      bifEntries: Array.isArray(record['bifEntries'])
        ? (record['bifEntries'] as TrickplayArtifact['bifEntries'])
        : [],
      ...(typeof record['thumbnailVttUri'] === 'string'
        ? { thumbnailVttUri: record['thumbnailVttUri'] }
        : {}),
      ...(typeof record['thumbnailVttContent'] === 'string'
        ? { thumbnailVttContent: record['thumbnailVttContent'] }
        : {}),
      frameCues: Array.isArray(record['frameCues'])
        ? (record['frameCues'] as TrickplayArtifact['frameCues'])
        : [],
      createdAt: String(record['createdAt']),
    };
  }

  private async persistArtifacts(
    pk: string,
    result: TrickplaySubtitlesResult,
    nowIso: string,
    correlationId?: string,
  ): Promise<void> {
    try {
      await this.store.putItem({ pk, sk: `${INGEST_TRICKPLAY_SUBTITLES_SORT_KEYS.JOB_PREFIX}${result.jobId}`, jobId: result.jobId, assetId: result.assetId, schemaVersion: result.schemaVersion });
      await this.store.putItem({ pk, sk: `${INGEST_TRICKPLAY_SUBTITLES_SORT_KEYS.TRICKPLAY_PREFIX}${result.trickplay.artifactId}`, ...result.trickplay });
      for (const subtitle of result.subtitles) {
        await this.store.putItem({ pk, sk: `${INGEST_TRICKPLAY_SUBTITLES_SORT_KEYS.SUBTITLE_PREFIX}${subtitle.trackId}`, ...subtitle });
      }
      await this.store.putItem({ pk, sk: `${INGEST_TRICKPLAY_SUBTITLES_SORT_KEYS.AUDIT_PREFIX}${result.jobId}`, ...result.auditRecord });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Persistence error';
      const ingestError = buildTrickplayIngestError({
        errorId: deterministicId('tperr', `${result.jobId}:${nowIso}`),
        code: TRICKPLAY_SUBTITLE_ERROR_CODES.PERSISTENCE_FAILED,
        message,
        occurredAt: nowIso,
        assetId: result.assetId,
        jobId: result.jobId,
        ...(correlationId !== undefined ? { correlationId } : {}),
        retryable: true,
      });
      throw new IngestTrickplaySubtitlesError({
        code: TRICKPLAY_SUBTITLE_ERROR_CODES.PERSISTENCE_FAILED,
        message,
        retryable: true,
        ingestError,
      });
    }
  }
}
