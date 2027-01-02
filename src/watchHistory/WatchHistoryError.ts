import { SecurityDomainError, type ErrorDescriptor } from '#src/errors/SecurityDomainError';
import { WATCH_HISTORY_ERROR_CODES, type WatchHistoryErrorCode } from './watchHistoryTypes.ts';

/** Exhaustive coupled registry mapping every `WatchHistoryErrorCode` to its HTTP status and default message. */
export const WATCH_HISTORY_ERROR_REGISTRY: Readonly<Record<WatchHistoryErrorCode, ErrorDescriptor>> = Object.freeze({
  [WATCH_HISTORY_ERROR_CODES.INVALID_INPUT]: Object.freeze({
    httpStatus: 400,
    defaultMessage: 'Invalid watch history input.',
  }),
  [WATCH_HISTORY_ERROR_CODES.NOT_FOUND]: Object.freeze({
    httpStatus: 404,
    defaultMessage: 'Watch history record not found.',
  }),
  [WATCH_HISTORY_ERROR_CODES.BATCH_LIMIT_EXCEEDED]: Object.freeze({
    httpStatus: 400,
    defaultMessage: 'Watch history batch limit exceeded.',
  }),
  [WATCH_HISTORY_ERROR_CODES.DUPLICATE_CONFLICT]: Object.freeze({
    httpStatus: 409,
    defaultMessage: 'Watch history duplicate conflict.',
  }),
});

/**
 * Typed domain error for watch-history validation, batch limits, and lookup failures.
 */
export class WatchHistoryError extends SecurityDomainError {
  readonly watchHistoryCode: WatchHistoryErrorCode;

  constructor(
    code: WatchHistoryErrorCode,
    message: string = WATCH_HISTORY_ERROR_REGISTRY[code].defaultMessage,
  ) {
    super('Watch History Error', code, message, WATCH_HISTORY_ERROR_REGISTRY[code].httpStatus);
    this.name = 'WatchHistoryError';
    this.watchHistoryCode = code;
  }
}
