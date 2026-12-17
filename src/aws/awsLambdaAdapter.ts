import crypto from 'node:crypto';
import {
  handleTtlRefreshStreamController,
  type TtlRefreshBatchResult,
} from '../controllers/streamEvents/ttlRefreshController.ts';
import { createSecurityPlaneRouter } from '../router/index.ts';
import type { SecurityPlaneServices } from '../types/dependencies.ts';
import type { HttpRequestEvent, TtlRefreshStreamEvent } from '../types/event.ts';
import {
  normalizeApiGatewayHeaders,
  parseApiGatewayBody,
  PAYLOAD_TOO_LARGE_CODE,
} from './apiGatewayParsing.ts';

/** Minimal subset of AWS API Gateway HTTP API v2.0 payload consumed by Lambda handlers. */
export interface ApiGatewayHttpV2Event {
  rawPath?: string;
  headers?: Readonly<Record<string, string | undefined>>;
  queryStringParameters?: Readonly<Record<string, string | undefined>>;
  pathParameters?: Readonly<Record<string, string | undefined>>;
  body?: string | null;
  isBase64Encoded?: boolean;
  requestContext?: {
    requestId?: string;
    http?: { method?: string; path?: string };
  };
}

/** AWS API Gateway HTTP API v2.0 structured response envelope. */
export interface ApiGatewayHttpV2Result {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

/** Minimal subset of an AWS SNS Lambda event containing JSON-encoded refresh messages. */
export interface SnsLambdaEvent {
  Records?: ReadonlyArray<{
    Sns?: { MessageId?: string; Message?: string };
  }>;
}

/** Translates an AWS API Gateway HTTP API v2 event into the framework-neutral `HttpRequestEvent`. */
export function adaptApiGatewayV2Event(event: ApiGatewayHttpV2Event): HttpRequestEvent {
  const headers = normalizeApiGatewayHeaders(event.headers);
  const method = (event.requestContext?.http?.method ?? 'GET').toUpperCase();
  const path = event.rawPath ?? event.requestContext?.http?.path ?? '/';
  const correlationId =
    headers['x-correlation-id'] ?? event.requestContext?.requestId ?? crypto.randomUUID();

  const pathParams: Record<string, string> = {};
  for (const [k, v] of Object.entries(event.pathParameters ?? {})) {
    if (typeof v === 'string') pathParams[k] = v;
  }

  return {
    method,
    path,
    headers,
    query: event.queryStringParameters ?? {},
    pathParams,
    body: parseApiGatewayBody(event.body, event.isBase64Encoded),
    correlationId,
  };
}

/** Wraps `createSecurityPlaneRouter` into an AWS API Gateway HTTP API v2 Lambda handler. */
export function createHttpApiLambdaHandler(
  services: SecurityPlaneServices,
): (event: ApiGatewayHttpV2Event) => Promise<ApiGatewayHttpV2Result> {
  const route = createSecurityPlaneRouter(services);

  return async function _handleApiGatewayV2Request(
    event: ApiGatewayHttpV2Event,
  ): Promise<ApiGatewayHttpV2Result> {
    let request: HttpRequestEvent;
    try {
      request = adaptApiGatewayV2Event(event);
    } catch (error: unknown) {
      if (error instanceof Error && error.name === PAYLOAD_TOO_LARGE_CODE) {
        return {
          statusCode: 413,
          headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
          body: JSON.stringify({
            code: 413,
            type: 'Payload Too Large',
            message: 'Request body exceeds 64KB limit.',
          }),
        };
      }

      return {
        statusCode: 400,
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
        body: JSON.stringify({
          code: 400,
          type: 'Invalid Request',
          message: 'Malformed JSON request body.',
        }),
      };
    }

    const res = await route(request);
    const defaultHeaders: Record<string, string> =
      res.statusCode >= 400
        ? { 'content-type': 'application/json', 'cache-control': 'no-store' }
        : { 'content-type': 'application/json' };

    return {
      statusCode: res.statusCode,
      headers: { ...defaultHeaders, ...res.headers },
      body: JSON.stringify(res.body),
    };
  };
}

/** Wraps `handleTtlRefreshStreamController` into an AWS SNS Lambda worker handler. */
export function createSnsRefreshLambdaHandler(
  services: SecurityPlaneServices,
): (event: SnsLambdaEvent) => Promise<TtlRefreshBatchResult> {
  return async function _handleSnsRefreshEvent(event: SnsLambdaEvent): Promise<TtlRefreshBatchResult> {
    const records: Array<{ userId: string; provider: string; attempt?: number }> = [];

    for (const entry of event.Records ?? []) {
      const message = entry.Sns?.Message;
      if (!message) continue;

      const parsed = JSON.parse(message) as { userId?: string; provider?: string; attempt?: number };
      if (typeof parsed.userId === 'string' && typeof parsed.provider === 'string') {
        records.push({ userId: parsed.userId, provider: parsed.provider, attempt: parsed.attempt });
      }
    }

    const streamEvent: TtlRefreshStreamEvent = {
      correlationId: event.Records?.[0]?.Sns?.MessageId ?? crypto.randomUUID(),
      records,
    };

    return handleTtlRefreshStreamController(streamEvent, services);
  };
}
