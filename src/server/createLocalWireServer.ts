import crypto from 'node:crypto';
import http from 'node:http';
import { createFailedResponse } from '#src/constants/envelopes';
import {
  MAX_INGRESS_BODY_BYTES,
  PAYLOAD_TOO_LARGE_ERROR_NAME,
} from '#src/ports/httpIngressPort';
import { createSecurityPlaneRouter } from '#src/router/index';
import type { SecurityPlaneServices } from '#src/types/dependencies';
import type { HttpRequestEvent } from '#src/types/event';

/**
 * Running local wire-protocol server handle for zero-cost offline & CI integration testing.
 */
export interface LocalWireServerHandle {
  readonly baseUrl: string;
  readonly port: number;
  close(): Promise<void>;
}

const MAX_BODY_BYTES = MAX_INGRESS_BODY_BYTES;

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown> | null> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      const err = new RangeError('Request body exceeds 64KB limit.');
      err.name = PAYLOAD_TOO_LARGE_ERROR_NAME;
      throw err;
    }

    chunks.push(buf);
  }

  if (chunks.length === 0) return null;

  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return null;

  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new SyntaxError('Request body must be a JSON object.');
  }

  return { ...parsed };
}

/**
 * Starts a zero-dependency Node `http.Server` exposing the exact RFC-001 §6.6 router
 * for local development, CI wire-protocol tests, and Composer DI integration.
 */
export async function startLocalWireServer(
  services: SecurityPlaneServices,
  port = 0,
  host = '127.0.0.1',
): Promise<LocalWireServerHandle> {
  const dispatch = createSecurityPlaneRouter(services);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${host}`);
    const query: Record<string, string | undefined> = {};
    url.searchParams.forEach((value, key) => {
      query[key] = value;
    });

    const headers: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      headers[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
    }

    try {
      const body = await readJsonBody(req);
      const event: HttpRequestEvent = {
        method: req.method ?? 'GET',
        path: url.pathname,
        headers,
        query,
        pathParams: {},
        body,
        correlationId: headers['x-correlation-id'] ?? crypto.randomUUID(),
      };

      const response = await dispatch(event);
      res.writeHead(response.statusCode, response.headers);
      res.end(JSON.stringify(response.body));
    } catch (err: unknown) {
      const isTooLarge = err instanceof Error && err.name === PAYLOAD_TOO_LARGE_ERROR_NAME;
      const isSyntax = err instanceof SyntaxError;
      const fallback = createFailedResponse(
        isTooLarge ? 'Payload Too Large' : isSyntax ? 'Invalid Request' : 'Internal Server Error',
        isTooLarge
          ? 'Request body exceeds 64KB limit.'
          : isSyntax
            ? 'Malformed JSON body.'
            : 'Unexpected control-plane failure.',
        isTooLarge ? 413 : isSyntax ? 400 : 500,
      );

      res.writeHead(fallback.statusCode, fallback.headers);
      res.end(JSON.stringify(fallback.body));
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(port, host, () => resolve());
  });

  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Expected TCP address info from wire server.');
  }

  return {
    baseUrl: `http://${host}:${address.port}`,
    port: address.port,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}
