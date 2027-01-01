import { SecurityDomainError } from '#src/errors/index';
import type { WatchHistoryErrorCode } from './watchHistoryTypes.ts';

/**
 * Typed domain error for watch-history validation, batch limits, and lookup failures.
 */
export class WatchHistoryError extends SecurityDomainError {
  readonly watchHistoryCode: WatchHistoryErrorCode;

  constructor(code: WatchHistoryErrorCode, message: string, statusCode = 400) {
    super('Watch History Error', code, message, statusCode);
    this.name = 'WatchHistoryError';
    this.watchHistoryCode = code;
  }
}
