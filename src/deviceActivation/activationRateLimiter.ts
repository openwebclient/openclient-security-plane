import { PARTITION_PREFIXES } from '#src/constants/security';
import { sha256Hex } from '#src/crypto/tokenUtils';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { RateLimitDecision } from './activationTypes.ts';

/**
 * Evaluates and increments a fixed-window per-IP or per-device activation rate limit in DynamoDB.
 */
export async function checkAndIncrementRateLimit(
  store: DynamoDocumentStore,
  scope: 'ip' | 'device',
  identifier: string,
  maxAttempts: number,
  windowSec: number,
  nowEpochSec: number,
): Promise<RateLimitDecision> {
  const safeWindow = Math.max(1, Math.floor(windowSec));
  const safeMax = Math.max(1, Math.floor(maxAttempts));
  const windowStart = Math.floor(nowEpochSec / safeWindow) * safeWindow;
  const resetAtEpochSec = windowStart + safeWindow;
  const retryAfterSeconds = Math.max(1, resetAtEpochSec - nowEpochSec);

  const pk = `${PARTITION_PREFIXES.RATE_LIMIT}${scope}:${sha256Hex(identifier.trim().toLowerCase())}`;
  const sk = `WINDOW#${windowStart}`;

  const existing = await store.getItem(pk, sk, true);
  const currentCount = existing && typeof existing['count'] === 'number' ? existing['count'] : 0;

  if (currentCount >= safeMax) {
    return {
      allowed: false,
      scope,
      limit: safeMax,
      remaining: 0,
      retryAfterSeconds,
      resetAtEpochSec,
    };
  }

  const nextCount = currentCount + 1;
  await store.putItem({
    pk,
    sk,
    ttl: resetAtEpochSec,
    scope,
    count: nextCount,
    windowStartEpochSec: windowStart,
    resetAtEpochSec,
  });

  return {
    allowed: true,
    scope,
    limit: safeMax,
    remaining: Math.max(0, safeMax - nextCount),
    retryAfterSeconds: 0,
    resetAtEpochSec,
  };
}
