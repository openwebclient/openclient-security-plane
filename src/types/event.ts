import type { SecurityAuditSeverity } from '#src/constants/security';

/**
 * Standard JSON response envelope shared across every API Gateway controller.
 */
export interface ApiResponseEnvelope<T = unknown> {
  code: number;
  type: string;
  message: string;
  data?: T | undefined;
}

/**
 * Normalized HTTP request event flowing through the Middleware-DI pipeline.
 */
export interface HttpRequestEvent {
  method: string;
  path: string;
  headers: Readonly<Record<string, string | undefined>>;
  query: Readonly<Record<string, string | undefined>>;
  pathParams: Readonly<Record<string, string>>;
  body: Record<string, unknown> | null;
  correlationId: string;
}

/**
 * Normalized HTTP response returned by controllers and rendered by the router/wire server.
 */
export interface HttpResponse<T = unknown> {
  statusCode: number;
  headers: Record<string, string>;
  body: ApiResponseEnvelope<T>;
}

/**
 * DynamoDB Stream / SNS event record triggering proactive OAuth credential refresh.
 */
export interface TtlRefreshStreamEvent {
  correlationId: string;
  records: ReadonlyArray<{
    userId: string;
    provider: string;
    attempt?: number | undefined;
  }>;
}

/**
 * Structured security audit event emitted with sensitive fields redacted.
 */
export interface SecurityAuditRecord {
  timestamp: string;
  correlationId: string;
  eventType: string;
  severity: SecurityAuditSeverity;
  details: Record<string, unknown>;
}
