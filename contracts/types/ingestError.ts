/** Canonical ingestion pipeline stages. */
export const INGEST_STAGES = Object.freeze({
  UPLOAD: 'upload',
  PROBE: 'probe',
  TRANSCODE: 'transcode',
  PACKAGE: 'package',
  PUBLISH: 'publish',
  VALIDATION: 'validation',
} as const);

/** Closed union of ingestion pipeline stages derived from `INGEST_STAGES`. */
export type IngestStage = (typeof INGEST_STAGES)[keyof typeof INGEST_STAGES];

const INGEST_STAGE_SET: ReadonlySet<unknown> = new Set(Object.values(INGEST_STAGES));

/** Runtime type guard for `IngestStage`. */
export const isIngestStage = (value: unknown): value is IngestStage =>
  typeof value === 'string' && INGEST_STAGE_SET.has(value);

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
