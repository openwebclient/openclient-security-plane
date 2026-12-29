export type IngestStage =
  | 'upload'
  | 'probe'
  | 'transcode'
  | 'package'
  | 'publish'
  | 'validation';

/**
 * Versioned structured error envelope emitted on ingestion pipeline failures.
 */
export interface IngestError {
  readonly schemaVersion: string;
  readonly errorId: string;
  readonly stage: IngestStage;
  readonly code: string;
  readonly message: string;
  readonly retryable: boolean;
  readonly occurredAt: string;
  readonly assetId?: string;
  readonly jobId?: string;
  readonly correlationId?: string;
}
