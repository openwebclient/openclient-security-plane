/** Lifecycle states for a dispatched transcode worker job. */
export const TRANSCODE_JOB_STATUSES = Object.freeze({
  QUEUED: 'queued',
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const);

export type TranscodeJobStatus = (typeof TRANSCODE_JOB_STATUSES)[keyof typeof TRANSCODE_JOB_STATUSES];

const VALID_TRANSCODE_JOB_STATUSES: ReadonlySet<string> = new Set(
  Object.values(TRANSCODE_JOB_STATUSES),
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPositiveFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** Runtime guard checking whether a value is a valid `TranscodeJobStatus`. */
export function isTranscodeJobStatus(value: unknown): value is TranscodeJobStatus {
  return typeof value === 'string' && VALID_TRANSCODE_JOB_STATUSES.has(value);
}

/**
 * Target encoding rendition parameters for a transcode job.
 */
export interface TranscodeRenditionTarget {
  readonly renditionId: string;
  readonly videoCodec: string;
  readonly audioCodec: string;
  readonly width: number;
  readonly height: number;
  readonly videoBitrateKbps: number;
  readonly audioBitrateKbps: number;
}

/**
 * Versioned transcode job contract dispatched to encoding workers.
 */
export interface TranscodeJob {
  readonly schemaVersion: string;
  readonly jobId: string;
  readonly assetId: string;
  readonly probeId: string;
  readonly status: TranscodeJobStatus;
  readonly outputPrefixUri: string;
  readonly renditions: readonly TranscodeRenditionTarget[];
  readonly priority: number;
  readonly createdAt: string;
  readonly updatedAt?: string;
}

/** Runtime guard validating a `TranscodeRenditionTarget` payload. */
export function isTranscodeRenditionTarget(value: unknown): value is TranscodeRenditionTarget {
  if (!isRecord(value)) return false;

  return (
    isNonEmptyString(value['renditionId']) &&
    isNonEmptyString(value['videoCodec']) &&
    isNonEmptyString(value['audioCodec']) &&
    isPositiveFiniteNumber(value['width']) &&
    isPositiveFiniteNumber(value['height']) &&
    isPositiveFiniteNumber(value['videoBitrateKbps']) &&
    isPositiveFiniteNumber(value['audioBitrateKbps'])
  );
}

/** Runtime guard validating a `TranscodeJob` payload contract. */
export function isTranscodeJob(value: unknown): value is TranscodeJob {
  if (!isRecord(value)) return false;

  if (
    !isNonEmptyString(value['schemaVersion']) ||
    !isNonEmptyString(value['jobId']) ||
    !isNonEmptyString(value['assetId']) ||
    !isNonEmptyString(value['probeId']) ||
    !isTranscodeJobStatus(value['status']) ||
    !isNonEmptyString(value['outputPrefixUri']) ||
    !isNonEmptyString(value['createdAt'])
  ) {
    return false;
  }

  if (typeof value['priority'] !== 'number' || !Number.isFinite(value['priority'])) {
    return false;
  }
  if (value['updatedAt'] !== undefined && !isNonEmptyString(value['updatedAt'])) {
    return false;
  }

  const renditions = value['renditions'];
  if (!Array.isArray(renditions)) {
    return false;
  }

  return renditions.every(isTranscodeRenditionTarget);
}
