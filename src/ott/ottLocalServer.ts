import http from 'node:http';
import { isPlainJsonObject } from '#src/aws/apiGatewayParsing';
import type { ApiGatewayHttpV2Event, ApiGatewayHttpV2Result } from '#src/aws/awsLambdaAdapter';
import type { SecurityPlaneServices } from '#src/types/dependencies';
import { createOttEdgeRouter } from './ottEdgeRouter.ts';
import { OttEdgeService } from './ottEdgeService.ts';

/** Running local OTT edge wire server handle exposing the base URL and graceful `close()`. */
export interface LocalOttWireServerHandle {
  readonly baseUrl: string;
  close(): Promise<void>;
}

function parseOptionalObjectBody(raw: string): Record<string, unknown> | null {
  if (!raw.trim()) return null;

  const parsed: unknown = JSON.parse(raw);
  return isPlainJsonObject(parsed) ? parsed : null;
}

/** Creates an AWS API Gateway HTTP API v2 Lambda handler backed by DynamoDB `OttEdgeService`. */
export function createOttEdgeLambdaHandler(
  services: SecurityPlaneServices,
): (event: ApiGatewayHttpV2Event) => Promise<ApiGatewayHttpV2Result> {
  const ottService = new OttEdgeService(services.config, services.store, services.crypto);
  const route = createOttEdgeRouter(ottService, services.store);

  return async function _ottEdgeLambdaAdapter(event: ApiGatewayHttpV2Event): Promise<ApiGatewayHttpV2Result> {
    const headers: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(event.headers ?? {})) {
      headers[k.toLowerCase()] = v;
    }

    let body: Record<string, unknown> | null = null;
    if (event.body && event.body.trim()) {
      const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
      body = parseOptionalObjectBody(raw);
    }

    const res = await route({
      method: event.requestContext?.http?.method ?? 'GET',
      path: event.rawPath ?? event.requestContext?.http?.path ?? '/',
      query: event.queryStringParameters ?? {},
      headers,
      body,
    });

    return {
      statusCode: res.statusCode,
      headers: res.headers,
      body: JSON.stringify(res.body),
    };
  };
}

/** Starts a local Node HTTP server executing the exact same `OttEdgeService` Lambda router for dual-mode CI tests. */
export async function startLocalOttWireServer(
  services: SecurityPlaneServices,
  port = 0,
): Promise<LocalOttWireServerHandle> {
  const ottService = new OttEdgeService(services.config, services.store, services.crypto);
  const route = createOttEdgeRouter(ottService, services.store);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));

    const parsedBody = parseOptionalObjectBody(Buffer.concat(chunks).toString('utf8'));
    const headers: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      headers[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : v;
    }

    const query: Record<string, string | undefined> = {};
    for (const [k, v] of url.searchParams.entries()) query[k] = v;

    const result = await route({ method: req.method ?? 'GET', path: url.pathname, query, headers, body: parsedBody });
    res.writeHead(result.statusCode, result.headers);
    res.end(JSON.stringify(result.body));
  });

  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Expected TCP address info from OTT wire server.');
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
