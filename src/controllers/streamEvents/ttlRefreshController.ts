import type { SecurityPlaneServices } from '../../types/dependencies.ts';
import type { TtlRefreshStreamEvent } from '../../types/event.ts';

/**
 * Per-batch settlement report returned by the DynamoDB Stream -> SNS refresh worker.
 */
export interface TtlRefreshBatchResult {
  refreshed: number;
  failed: Array<{ userId: string; provider: string; error: string }>;
}

/**
 * Partial-failure-tolerant async stream/SNS controller (RFC-001 §8.4):
 * isolates per-record refresh errors so one bad partner token never aborts healthy siblings.
 */
export async function handleTtlRefreshStreamController(
  event: TtlRefreshStreamEvent,
  services: SecurityPlaneServices,
): Promise<TtlRefreshBatchResult> {
  if (!Array.isArray(event.records) || event.records.length === 0) {
    return { refreshed: 0, failed: [] };
  }

  let refreshed = 0;
  const failed: Array<{ userId: string; provider: string; error: string }> = [];

  await Promise.all(
    event.records.map(async function _refreshSingleRecord(rec) {
      try {
        await services.oauthVaultService.refreshPartnerToken(rec.userId, rec.provider, event.correlationId);
        refreshed += 1;
      } catch (err: unknown) {
        failed.push({
          userId: rec.userId,
          provider: rec.provider,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }),
  );

  return { refreshed, failed };
}
