import { MULTIPART_LIMITS, MultipartWriterError } from './types.ts';

/**
 * Configuration for bounded exponential backoff with jitter.
 */
export interface RetryPolicyOptions {
  readonly maxRetries?: number;
  readonly baseBackoffMs?: number;
  readonly maxBackoffMs?: number;
  readonly random?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly onRetry?: (attempt: number, delayMs: number, err: unknown) => void;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export function isNonRetryableMultipartError(err: unknown): boolean {
  if (err instanceof MultipartWriterError) {
    return !err.retryable;
  }
  if (err instanceof TypeError || err instanceof RangeError) {
    return true;
  }

  if (err instanceof Error) {
    return (
      err.name === 'ConditionalCheckFailedException' ||
      err.name === 'DynamoConditionalCheckError' ||
      err.name === 'ConditionalWriteConflictError'
    );
  }
  return false;
}

export async function executeWithBackoff<T>(
  operation: () => Promise<T>,
  options: RetryPolicyOptions = {},
): Promise<{ result: T; attempts: number; retries: number }> {
  const maxRetries = Math.max(0, options.maxRetries ?? MULTIPART_LIMITS.DEFAULT_MAX_RETRIES);
  const baseBackoffMs = Math.max(0, options.baseBackoffMs ?? MULTIPART_LIMITS.DEFAULT_BASE_BACKOFF_MS);
  const maxBackoffMs = Math.max(baseBackoffMs, options.maxBackoffMs ?? MULTIPART_LIMITS.DEFAULT_MAX_BACKOFF_MS);
  const random = options.random ?? Math.random;
  const sleep = options.sleep ?? defaultSleep;

  let attempts = 0;
  let retries = 0;

  while (true) {
    attempts += 1;
    try {
      const result = await operation();
      return { result, attempts, retries };
    } catch (err: unknown) {
      if (isNonRetryableMultipartError(err) || retries >= maxRetries) {
        throw err;
      }

      const expDelay = Math.min(maxBackoffMs, baseBackoffMs * 2 ** retries);
      const jitter = Math.floor(random() * Math.max(1, expDelay));
      const delayMs = Math.min(maxBackoffMs, expDelay + jitter);
      retries += 1;
      options.onRetry?.(attempts, delayMs, err);
      await sleep(delayMs);
    }
  }
}
