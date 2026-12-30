import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SecurityDomainError } from '#src/errors/index';
import type {
  RealtimeWssCloseHandler,
  RealtimeWssErrorHandler,
  RealtimeWssMessageHandler,
  RealtimeWssOpenHandler,
  RealtimeWssPort,
  RealtimeWssReadyState,
  RealtimeWssSocket,
} from '#src/ports/index';
import { RealtimeWssBridge } from '../realtimeWssBridge.ts';
import type { NormalizedRealtimeEvent, RealtimeWssBridgeState } from '../realtimeWssTypes.ts';

class FakeWssSocket implements RealtimeWssSocket {
  readyState: RealtimeWssReadyState = 'connecting';
  readonly sent: string[] = [];
  closeCount = 0;
  private openHandlers = new Set<RealtimeWssOpenHandler>();
  private messageHandlers = new Set<RealtimeWssMessageHandler>();
  private closeHandlers = new Set<RealtimeWssCloseHandler>();
  private errorHandlers = new Set<RealtimeWssErrorHandler>();

  send(data: string): void {
    this.sent.push(data);
  }

  close(code = 1000, reason = ''): void {
    this.closeCount += 1;
    this.readyState = 'closed';
    for (const h of this.closeHandlers) h(code, reason);
  }

  onOpen(h: RealtimeWssOpenHandler): () => void {
    this.openHandlers.add(h);
    return () => this.openHandlers.delete(h);
  }

  onMessage(h: RealtimeWssMessageHandler): () => void {
    this.messageHandlers.add(h);
    return () => this.messageHandlers.delete(h);
  }

  onClose(h: RealtimeWssCloseHandler): () => void {
    this.closeHandlers.add(h);
    return () => this.closeHandlers.delete(h);
  }

  onError(h: RealtimeWssErrorHandler): () => void {
    this.errorHandlers.add(h);
    return () => this.errorHandlers.delete(h);
  }

  emitOpen(): void {
    this.readyState = 'open';
    for (const h of this.openHandlers) h();
  }

  emitMessage(payload: string): void {
    for (const h of this.messageHandlers) h(payload);
  }

  emitError(err: Error): void {
    for (const h of this.errorHandlers) h(err);
  }

  get listenerCount(): number {
    return this.openHandlers.size + this.messageHandlers.size + this.closeHandlers.size + this.errorHandlers.size;
  }
}

const POLICY = { allowedHosts: ['eventsub.example-live.net'] } as const;

describe('RealtimeWssBridge', () => {
  it('blocks non-wss:// and private/non-allowlisted URLs fail-closed with 403', () => {
    const port: RealtimeWssPort = { connect: () => new FakeWssSocket() };
    for (const badUrl of ['ws://eventsub.example-live.net/ws', 'wss://127.0.0.1/ws', 'wss://evil.example/ws']) {
      const bridge = new RealtimeWssBridge({
        providerId: 'twitch', wssUrl: badUrl, ssrfPolicy: POLICY, port, onEvent: () => {},
      });
      assert.throws(() => bridge.connect(), (err: unknown) => (
        err instanceof SecurityDomainError && err.statusCode === 403
      ));
      bridge.dispose();
    }
  });

  it('connects to allowlisted wss://, enforces bounded queue overflow, and disposes deterministically', () => {
    const sockets: FakeWssSocket[] = [];
    const events: NormalizedRealtimeEvent[] = [];
    const drops: Array<{ count: number; reason: string }> = [];
    const states: RealtimeWssBridgeState[] = [];
    const bridge = new RealtimeWssBridge({
      providerId: 'twitch',
      wssUrl: 'wss://eventsub.example-live.net/ws',
      ssrfPolicy: POLICY,
      port: { connect: () => { const s = new FakeWssSocket(); sockets.push(s); return s; } },
      onEvent: (e) => events.push(e),
      onDrop: (count, reason) => drops.push({ count, reason }),
      onStateChange: (s) => states.push(s),
      maxQueueSize: 2,
      rateLimitCapacity: 1,
      rateLimitRefillPerSec: 0.001,
      nowMs: () => 1000,
    });

    bridge.connect();
    const sock = sockets[0];
    assert.ok(sock);
    sock.emitOpen();
    assert.equal(bridge.currentState, 'connected');
    assert.equal(bridge.send('SUB #chan'), true);
    assert.equal(bridge.send('SUB #blocked'), false);

    for (let i = 0; i < 4; i += 1) {
      sock.emitMessage(`:u${i}!u@tmi PRIVMSG #chan :msg${i}`);
    }
    assert.equal(bridge.queuedCount, 2);
    assert.ok(drops.some((d) => d.reason === 'queue_overflow'));
    assert.ok(drops.some((d) => d.reason === 'rate_limited'));

    bridge.dispose();
    assert.equal(bridge.currentState, 'disposed');
    assert.equal(bridge.queuedCount, 0);
    assert.equal(sock.listenerCount, 0);
    assert.equal(sock.closeCount, 1);
    bridge.dispose();
    assert.equal(states.at(-1), 'disposed');
  });

  it('triggers heartbeat timeout and bounded reconnect backoff, then closes after maxReconnectAttempts', async () => {
    const sockets: FakeWssSocket[] = [];
    let now = 0;
    const bridge = new RealtimeWssBridge({
      providerId: 'twitch',
      wssUrl: 'wss://eventsub.example-live.net/ws',
      ssrfPolicy: POLICY,
      port: { connect: () => { const s = new FakeWssSocket(); sockets.push(s); return s; } },
      onEvent: () => {},
      heartbeatIntervalMs: 10,
      heartbeatTimeoutMs: 15,
      baseReconnectMs: 10,
      maxReconnectMs: 20,
      maxReconnectAttempts: 1,
      nowMs: () => now,
    });

    bridge.connect();
    sockets[0]?.emitOpen();
    now = 25;
    await new Promise((r) => setTimeout(r, 45));
    assert.ok(sockets.length >= 2);
    sockets[1]?.emitError(new Error('drop'));
    assert.equal(bridge.currentState, 'closed');
    bridge.dispose();
  });
});
