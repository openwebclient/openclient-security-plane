import {
  buildOpsEmfPayload,
  clampOpsText,
  computeOpsP95,
  isOpsSignalKind,
  OPS_SIGNAL_KINDS,
  OPS_SIGNALS_LIMITS,
  sanitizeOpsSignalEvent,
  type OpsSignalEvent,
  type OpsSignalKind,
  type OpsSignalsBatchInput,
  type OpsSignalsIngestResult,
  type OpsSignalsSummary,
} from './opsSignalsHelpers.ts';

export {
  isOpsSignalKind,
  OPS_SIGNAL_KINDS,
  OPS_SIGNALS_LIMITS,
  type OpsSignalEvent,
  type OpsSignalKind,
  type OpsSignalsBatchInput,
  type OpsSignalsIngestResult,
  type OpsSignalsSummary,
};

/**
 * Zero-cost (`$0/mo` AWS CloudWatch Free Tier EMF) operational signal ingestion service
 * with strict PII redaction, payload caps, and a bounded in-memory rollup ring buffer.
 */
export class OpsSignalsService {
  private readonly stage: string;
  private readonly emitMetricLog: (line: string) => void;
  private readonly retained: OpsSignalEvent[] = [];
  private totalIngested = 0;
  private totalDropped = 0;

  constructor(stage: string, emitMetricLog?: (line: string) => void) {
    this.stage = stage;
    this.emitMetricLog = emitMetricLog ?? (() => {});
  }

  ingestBatch(input: OpsSignalsBatchInput): OpsSignalsIngestResult {
    const rawEvents = Array.isArray(input.events) ? input.events : [];
    const slice = rawEvents.slice(0, OPS_SIGNALS_LIMITS.maxBatchEvents);
    let dropped = Math.max(0, rawEvents.length - slice.length);
    let accepted = 0;
    let batchErrors = 0;
    let maxLcpMs: number | null = null;

    const appName = clampOpsText(input.app || 'openclient-spa');
    const defaultTarget = clampOpsText(input.targetId || 'unknown');
    const defaultSession = clampOpsText(input.sessionId || '');

    for (const raw of slice) {
      const sanitized = raw && typeof raw === 'object'
        ? sanitizeOpsSignalEvent(raw, defaultTarget, defaultSession)
        : null;
      if (!sanitized) {
        dropped += 1;
        continue;
      }

      if (this.retained.length >= OPS_SIGNALS_LIMITS.maxRetainedEvents) {
        this.retained.shift();
      }

      this.retained.push(sanitized);
      accepted += 1;

      if (sanitized.kind === OPS_SIGNAL_KINDS.RUNTIME_ERROR) batchErrors += 1;
      if (sanitized.kind === OPS_SIGNAL_KINDS.WEB_VITAL && sanitized.name.toUpperCase() === 'LCP' && typeof sanitized.value === 'number') {
        maxLcpMs = maxLcpMs === null ? sanitized.value : Math.max(maxLcpMs, sanitized.value);
      }
    }

    this.totalIngested += accepted;
    this.totalDropped += dropped;

    const emfEmitted = accepted > 0;
    if (emfEmitted) {
      this.emitMetricLog(JSON.stringify(buildOpsEmfPayload(this.stage, appName, accepted, batchErrors, maxLcpMs)));
    }

    return Object.freeze({ accepted, dropped, emfEmitted });
  }

  getSummary(): OpsSignalsSummary {
    const countsByKind: Record<OpsSignalKind, number> = {
      [OPS_SIGNAL_KINDS.WEB_VITAL]: 0,
      [OPS_SIGNAL_KINDS.PLAYBACK_QOE]: 0,
      [OPS_SIGNAL_KINDS.ROUTE_VIEW]: 0,
      [OPS_SIGNAL_KINDS.RUNTIME_ERROR]: 0,
      [OPS_SIGNAL_KINDS.MEMORY_SNAPSHOT]: 0,
      [OPS_SIGNAL_KINDS.CUSTOM]: 0,
    };

    const routeViews: Record<string, number> = {};
    const errorCountsByCode: Record<string, number> = {};
    const lcpValues: number[] = [];
    const startupValues: number[] = [];
    let latestMemory: OpsSignalsSummary['latestMemory'] = null;

    for (const ev of this.retained) {
      countsByKind[ev.kind] += 1;

      if (ev.kind === OPS_SIGNAL_KINDS.RUNTIME_ERROR && ev.errorCode) {
        errorCountsByCode[ev.errorCode] = (errorCountsByCode[ev.errorCode] ?? 0) + 1;
      }

      if (ev.kind === OPS_SIGNAL_KINDS.ROUTE_VIEW && ev.route) {
        routeViews[ev.route] = (routeViews[ev.route] ?? 0) + 1;
      } else if (ev.kind === OPS_SIGNAL_KINDS.WEB_VITAL && ev.name.toUpperCase() === 'LCP' && typeof ev.value === 'number') {
        lcpValues.push(ev.value);
      } else if (ev.kind === OPS_SIGNAL_KINDS.PLAYBACK_QOE && ev.name === 'startup_ms' && typeof ev.value === 'number') {
        startupValues.push(ev.value);
      } else if (ev.kind === OPS_SIGNAL_KINDS.MEMORY_SNAPSHOT && ev.attrs) {
        const heapVal = ev.attrs['jsHeapUsedMb'];
        latestMemory = {
          mountedComponents: Number(ev.attrs['mountedComponents'] ?? 0),
          reclaimedRegions: Number(ev.attrs['reclaimedRegions'] ?? 0),
          jsHeapUsedMb: typeof heapVal === 'number' ? heapVal : null,
        };
      }
    }

    return Object.freeze({
      totalIngested: this.totalIngested,
      totalDropped: this.totalDropped,
      retainedCount: this.retained.length,
      countsByKind: Object.freeze(countsByKind),
      routeViews: Object.freeze(routeViews),
      errorCount: countsByKind.runtime_error,
      errorCountsByCode: Object.freeze(errorCountsByCode),
      lcpP95Ms: computeOpsP95(lcpValues),
      playbackStartupP95Ms: computeOpsP95(startupValues),
      latestMemory,
    });
  }
}
