import type { RealtimeWssSocket } from '#src/ports/index';
import { normalizeRealtimeFrame, TokenBucketLimiter } from './realtimeWssNormalize.ts';
import type {
  NormalizedRealtimeEvent,
  RealtimeWssBridgeOptions,
  RealtimeWssBridgeState,
} from './realtimeWssTypes.ts';
import { validateOutboundUrl } from './ssrfAllowlist.ts';

/**
 * Provider-agnostic `RealtimeWssPort` live event bridge with fail-closed `wss://` SSRF
 * validation, bounded reconnect backoff, heartbeat timeout, bounded backpressure queue,
 * token-bucket rate limiting, and deterministic `dispose()` cleanup.
 */
export class RealtimeWssBridge {
  private readonly opts: RealtimeWssBridgeOptions;
  private readonly queue: NormalizedRealtimeEvent[] = [];
  private readonly limiter: TokenBucketLimiter;
  private readonly nowMs: () => number;
  private socket: RealtimeWssSocket | undefined;
  private unsubscribers: Array<() => void> = [];
  private heartbeatTimer: ReturnType<typeof setInterval> | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private state: RealtimeWssBridgeState = 'idle';
  private reconnectAttempt = 0;
  private lastActivityMs = 0;

  constructor(options: RealtimeWssBridgeOptions) {
    this.opts = options;
    this.nowMs = options.nowMs ?? (() => Date.now());
    this.limiter = new TokenBucketLimiter(
      options.rateLimitCapacity ?? 20,
      options.rateLimitRefillPerSec ?? 10,
      this.nowMs(),
    );
  }

  get currentState(): RealtimeWssBridgeState {
    return this.state;
  }

  get queuedCount(): number {
    return this.queue.length;
  }

  connect(): void {
    if (this.state === 'disposed') return;
    const validated = validateOutboundUrl(this.opts.wssUrl, {
      allowedHosts: this.opts.ssrfPolicy.allowedHosts,
      allowedPorts: this.opts.ssrfPolicy.allowedPorts,
      allowedSchemes: ['wss:'],
    });
    this.clearSocketAndTimers();
    this.setState(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting');
    this.lastActivityMs = this.nowMs();

    const sock = this.opts.port.connect(validated.href);
    this.socket = sock;
    this.unsubscribers = [
      sock.onOpen(() => this.handleOpen()),
      sock.onMessage((payload) => this.handleMessage(payload)),
      sock.onClose(() => this.handleDisconnect()),
      sock.onError(() => this.handleDisconnect()),
    ];
  }

  send(data: string): boolean {
    if (this.state !== 'connected' || !this.socket || !this.limiter.consume(this.nowMs())) {
      if (this.state === 'connected') this.opts.onDrop?.(1, 'rate_limited');
      return false;
    }
    this.socket.send(data);
    return true;
  }

  flushQueue(): number {
    let flushed = 0;
    while (this.queue.length > 0 && this.state !== 'disposed') {
      if (!this.limiter.consume(this.nowMs())) {
        this.opts.onDrop?.(this.queue.length, 'rate_limited');
        break;
      }
      const next = this.queue.shift();
      if (next) {
        this.opts.onEvent(next);
        flushed += 1;
      }
    }
    return flushed;
  }

  dispose(): void {
    if (this.state === 'disposed') return;
    this.clearSocketAndTimers();
    this.queue.length = 0;
    this.setState('disposed');
  }

  private handleOpen(): void {
    if (this.state === 'disposed') return;
    this.reconnectAttempt = 0;
    this.lastActivityMs = this.nowMs();
    this.setState('connected');
    this.startHeartbeat();
  }

  private handleMessage(raw: string): void {
    if (this.state === 'disposed') return;
    this.lastActivityMs = this.nowMs();
    const event = normalizeRealtimeFrame(raw, this.opts.providerId, this.lastActivityMs);
    if (event.kind === 'heartbeat') return;

    const maxQueue = Math.max(1, this.opts.maxQueueSize ?? 256);
    if (this.queue.length >= maxQueue) {
      this.queue.shift();
      this.opts.onDrop?.(1, 'queue_overflow');
    }
    this.queue.push(event);
    this.flushQueue();
  }

  private handleDisconnect(): void {
    if (this.state === 'disposed' || this.state === 'closed') return;
    this.clearSocketAndTimers();

    const maxAttempts = this.opts.maxReconnectAttempts ?? 5;
    if (this.reconnectAttempt >= maxAttempts) {
      this.setState('closed');
      return;
    }

    const baseMs = this.opts.baseReconnectMs ?? 500;
    const maxMs = this.opts.maxReconnectMs ?? 30_000;
    const delayMs = Math.min(maxMs, baseMs * 2 ** this.reconnectAttempt);
    this.reconnectAttempt += 1;
    this.setState('reconnecting');
    this.reconnectTimer = setTimeout(() => this.connect(), delayMs);
  }

  private startHeartbeat(): void {
    const intervalMs = this.opts.heartbeatIntervalMs ?? 15_000;
    const timeoutMs = this.opts.heartbeatTimeoutMs ?? 30_000;
    this.heartbeatTimer = setInterval(() => {
      if (this.state !== 'connected' || !this.socket) return;
      if (this.nowMs() - this.lastActivityMs >= timeoutMs) {
        this.handleDisconnect();
        return;
      }
      this.socket.send('PING');
    }, intervalMs);
  }

  private clearSocketAndTimers(): void {
    if (this.heartbeatTimer !== undefined) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = undefined;
    }
    if (this.reconnectTimer !== undefined) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }

    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers = [];
    if (this.socket && this.socket.readyState !== 'closed') {
      this.socket.close(1000, 'bridge_cleanup');
    }
    this.socket = undefined;
  }

  private setState(next: RealtimeWssBridgeState): void {
    if (this.state === next) return;
    this.state = next;
    this.opts.onStateChange?.(next);
  }
}
