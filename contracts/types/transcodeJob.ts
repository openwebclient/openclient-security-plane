export type TranscodeJobStatus = 'queued' | 'running' | 'completed' | 'failed';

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
