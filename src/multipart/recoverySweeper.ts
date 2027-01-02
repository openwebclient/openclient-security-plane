import { MS_PER_SECOND } from '#src/constants/time';
import type { DocumentAndTtlKvStorePort } from '#src/ports/storagePort';
import { toDocumentPk } from './chunking.ts';
import { parseMultipartHeader, parseMultipartLease } from './recordParsers.ts';
import {
  MULTIPART_SCHEMA_VERSION,
} from './types.ts';
import type {
  RecoveryDocumentAudit,
  RecoverySweepOptions,
  RecoverySweepReport,
} from './recoveryTypes.ts';

function extractUploadIdFromChunkSk(sk: string): string | null {
  if (!sk.startsWith('CHUNK#')) return null;

  const rest = sk.slice('CHUNK#'.length);
  const sepIdx = rest.indexOf('#');
  return sepIdx > 0 ? rest.slice(0, sepIdx) : null;
}

/**
 * Scans document partitions for orphaned multipart chunks left behind by crashed or
 * expired-lease uploads. Supports `dryRun` mode and emits a deterministic audit report.
 */
export async function sweepMultipartOrphans(
  store: DocumentAndTtlKvStorePort,
  options: RecoverySweepOptions,
  nowEpochSec: () => number = () => Math.floor(Date.now() / MS_PER_SECOND),
): Promise<RecoverySweepReport> {
  const dryRun = options.dryRun ?? false;
  const now = nowEpochSec();
  const audits: RecoveryDocumentAudit[] = [];
  let documentsWithOrphans = 0;
  let totalOrphansFound = 0;
  let totalOrphansCleaned = 0;

  for (const documentId of options.documentIds) {
    const pk = toDocumentPk(documentId);
    const header = parseMultipartHeader(await store.getItem(pk, 'HEADER', true));
    const lease = parseMultipartLease(await store.getItem(pk, 'LEASE', true));

    const activeUploadId = header?.activeUploadId ?? null;
    const activeLeaseUploadId = lease && lease.expiresAtEpochSec > now ? lease.uploadId : null;

    const allChunks = await store.queryByPk(pk, 'CHUNK#');
    const orphanChunkKeys: string[] = [];

    for (const chunk of allChunks) {
      const chunkUploadId = extractUploadIdFromChunkSk(chunk.sk);
      if (!chunkUploadId) continue;
      if (chunkUploadId === activeUploadId || chunkUploadId === activeLeaseUploadId) continue;

      orphanChunkKeys.push(chunk.sk);
    }

    let cleanedCount = 0;
    if (!dryRun && orphanChunkKeys.length > 0) {
      for (const sk of orphanChunkKeys) {
        await store.deleteItem(pk, sk);
        cleanedCount += 1;
      }
    }

    if (orphanChunkKeys.length > 0) {
      documentsWithOrphans += 1;
      totalOrphansFound += orphanChunkKeys.length;
      totalOrphansCleaned += cleanedCount;
    }

    const action: RecoveryDocumentAudit['action'] =
      orphanChunkKeys.length === 0 ? 'none' : dryRun ? 'would-clean-orphans' : 'cleaned-orphans';

    audits.push({
      documentId,
      action,
      activeUploadId,
      activeLeaseUploadId,
      orphanChunkKeys,
      cleanedCount,
    });
  }

  return {
    schemaVersion: MULTIPART_SCHEMA_VERSION,
    dryRun,
    scannedDocuments: options.documentIds.length,
    documentsWithOrphans,
    totalOrphansFound,
    totalOrphansCleaned,
    audits,
  };
}
