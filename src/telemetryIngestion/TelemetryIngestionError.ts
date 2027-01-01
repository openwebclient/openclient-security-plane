import { SecurityDomainError } from '#src/errors/index';
import {
  TELEMETRY_ERROR_CODES,
  type TelemetryErrorCode,
} from './contracts.ts';

const ERROR_STATUS_MAP: Readonly<Record<TelemetryErrorCode, number>> = Object.freeze({
  [TELEMETRY_ERROR_CODES.INVALID_INPUT]: 400,
  [TELEMETRY_ERROR_CODES.BATCH_TOO_LARGE]: 413,
  [TELEMETRY_ERROR_CODES.PAYLOAD_TOO_LARGE]: 413,
  [TELEMETRY_ERROR_CODES.SCHEMA_NOT_FOUND]: 422,
  [TELEMETRY_ERROR_CODES.SCHEMA_VALIDATION_FAILED]: 422,
  [TELEMETRY_ERROR_CODES.SCHEMA_INCOMPATIBLE]: 409,
  [TELEMETRY_ERROR_CODES.PERSISTENCE_FAILED]: 500,
});

/** Construction options for `TelemetryIngestionError`. */
export interface TelemetryIngestionErrorOptions {
  readonly code: TelemetryErrorCode;
  readonly message: string;
  readonly retryable?: boolean;
}

/** Typed fail-closed domain error emitted by telemetry ingestion. */
export class TelemetryIngestionError extends SecurityDomainError {
  public readonly telemetryCode: TelemetryErrorCode;
  public readonly retryable: boolean;

  public constructor(options: TelemetryIngestionErrorOptions) {
    super(
      'Telemetry Ingestion Error',
      options.code,
      options.message,
      ERROR_STATUS_MAP[options.code],
    );
    this.name = 'TelemetryIngestionError';
    this.telemetryCode = options.code;
    this.retryable = options.retryable ?? false;
  }
}
