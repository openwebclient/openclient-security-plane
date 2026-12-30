/** Connection lifecycle state of a `RealtimeWssSocket`. */
export type RealtimeWssReadyState = 'connecting' | 'open' | 'closing' | 'closed';

/** Callback invoked when a `RealtimeWssSocket` finishes its TLS/WebSocket handshake. */
export type RealtimeWssOpenHandler = () => void;

/** Callback invoked when a text frame arrives on a `RealtimeWssSocket`. */
export type RealtimeWssMessageHandler = (payload: string) => void;

/** Callback invoked when a `RealtimeWssSocket` closes. */
export type RealtimeWssCloseHandler = (code: number, reason: string) => void;

/** Callback invoked when a transport error occurs on a `RealtimeWssSocket`. */
export type RealtimeWssErrorHandler = (error: Error) => void;

/** Minimal provider-agnostic WebSocket client handle with deterministic listener unsubscribe. */
export interface RealtimeWssSocket {
  readonly readyState: RealtimeWssReadyState;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onOpen(handler: RealtimeWssOpenHandler): () => void;
  onMessage(handler: RealtimeWssMessageHandler): () => void;
  onClose(handler: RealtimeWssCloseHandler): () => void;
  onError(handler: RealtimeWssErrorHandler): () => void;
}

/** Vendor-neutral outbound WSS transport port (RFC-003 §2.7). */
export interface RealtimeWssPort {
  connect(validatedWssUrl: string): RealtimeWssSocket;
}
