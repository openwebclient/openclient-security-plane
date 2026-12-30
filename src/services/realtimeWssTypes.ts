import type { RealtimeWssPort } from '#src/ports/index';
import type { SsrfAllowlistPolicy } from './ssrfAllowlist.ts';

/** Normalized live-streaming event categories across EventSub and IRC-to-JSON frames. */
export type RealtimeEventKind =
  | 'chat'
  | 'moderation'
  | 'channel_points'
  | 'poll'
  | 'prediction'
  | 'raid'
  | 'hype_train'
  | 'whisper'
  | 'drops'
  | 'heartbeat'
  | 'unknown';

/** Provider-agnostic normalized real-time frame emitted by `RealtimeWssBridge`. */
export interface NormalizedRealtimeEvent {
  readonly kind: RealtimeEventKind;
  readonly providerId: string;
  readonly eventId: string;
  readonly occurredAtEpochMs: number;
  readonly channelId?: string | undefined;
  readonly actor?: string | undefined;
  readonly text?: string | undefined;
  readonly payload: Readonly<Record<string, unknown>>;
}

/** Lifecycle states of `RealtimeWssBridge`. */
export type RealtimeWssBridgeState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'closed'
  | 'disposed';

/** Configuration for `RealtimeWssBridge`. */
export interface RealtimeWssBridgeOptions {
  readonly providerId: string;
  readonly wssUrl: string;
  readonly ssrfPolicy: SsrfAllowlistPolicy;
  readonly port: RealtimeWssPort;
  readonly onEvent: (event: NormalizedRealtimeEvent) => void;
  readonly onStateChange?: ((state: RealtimeWssBridgeState) => void) | undefined;
  readonly onDrop?: ((droppedCount: number, reason: 'queue_overflow' | 'rate_limited') => void) | undefined;
  readonly heartbeatIntervalMs?: number | undefined;
  readonly heartbeatTimeoutMs?: number | undefined;
  readonly baseReconnectMs?: number | undefined;
  readonly maxReconnectMs?: number | undefined;
  readonly maxReconnectAttempts?: number | undefined;
  readonly maxQueueSize?: number | undefined;
  readonly rateLimitCapacity?: number | undefined;
  readonly rateLimitRefillPerSec?: number | undefined;
  readonly nowMs?: (() => number) | undefined;
}
