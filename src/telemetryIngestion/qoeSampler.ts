import { createHash } from 'node:crypto';
import { TELEMETRY_LIMITS } from './constants.ts';
import {
  TELEMETRY_CHANNELS,
  TELEMETRY_ERROR_CODES,
  type QoeSamplingConfig,
  type TelemetryChannel,
  type TelemetryEventInput,
} from './contracts.ts';
import { TelemetryIngestionError } from './TelemetryIngestionError.ts';

/** Deterministic sampling decision for a telemetry event. */
export interface QoeSampleDecision {
  readonly channel: TelemetryChannel;
  readonly sampled: boolean;
  readonly sampleRate: number;
  readonly bucket: number;
}

function deterministicBucket(seed: string): number {
  const digest = createHash('sha256').update(seed).digest();
  const integer = digest.readUInt32BE(0);
  return integer / 0x1_0000_0000;
}

/**
 * Evaluates deterministic channel routing and QoE sampling for an event.
 * Standard channel events are always sampled (`sampleRate = 1`).
 */
export function evaluateQoeSample(params: {
  readonly tenantId: string;
  readonly event: TelemetryEventInput;
  readonly schemaChannel: TelemetryChannel;
  readonly config?: QoeSamplingConfig;
}): QoeSampleDecision {
  const channel = params.event.channel ?? params.schemaChannel;
  if (channel !== TELEMETRY_CHANNELS.QOE) {
    return {
      channel,
      sampled: true,
      sampleRate: 1,
      bucket: 0,
    };
  }

  const sampleRate = params.config?.sampleRate ?? TELEMETRY_LIMITS.defaultQoeSampleRate;
  if (!Number.isFinite(sampleRate) || sampleRate < 0 || sampleRate > 1) {
    throw new TelemetryIngestionError({
      code: TELEMETRY_ERROR_CODES.INVALID_INPUT,
      message: `Invalid QoE sampleRate "${sampleRate}". Expected a number in [0, 1].`,
    });
  }

  if (params.config?.alwaysSampleErrors && params.event.payload['fatal'] === true) {
    return {
      channel,
      sampled: true,
      sampleRate: 1,
      bucket: 0,
    };
  }

  const seed = `${params.tenantId}:${params.event.sessionId ?? params.event.eventId}`;
  const bucket = deterministicBucket(seed);

  return {
    channel,
    sampled: bucket < sampleRate,
    sampleRate,
    bucket,
  };
}
