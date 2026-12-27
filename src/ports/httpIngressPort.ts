import type { HttpRequestEvent, HttpResponse } from '#src/types/event';

/** Canonical 64 KB HTTP ingress body cap enforced across cloud and local wire adapters. */
export const MAX_INGRESS_BODY_BYTES = 64 * 1024;

/** Canonical cache-control header required on auth and error envelopes. */
export const NO_STORE_CACHE_CONTROL = 'no-store';

/** Sentinel error name used across ingress adapters for HTTP 413 Payload Too Large framing violations. */
export const PAYLOAD_TOO_LARGE_ERROR_NAME = 'PAYLOAD_TOO_LARGE';

/** Local development CORS allowlist defaults; production origins are injected at the composition root. */
export const DEFAULT_ALLOWED_CORS_ORIGINS: ReadonlyArray<string> = Object.freeze([
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  'http://localhost:5173',
]);

/** Provider-agnostic HTTP edge ingress contract preserving 64 KB cap and `no-store` wire parity. */
export interface HttpIngressAdapterPort<TRawEvent, TRawResponse> {
  readonly maxBodyBytes: number;
  adaptRequest(event: TRawEvent): HttpRequestEvent;
  formatResponse(response: HttpResponse): TRawResponse;
}
