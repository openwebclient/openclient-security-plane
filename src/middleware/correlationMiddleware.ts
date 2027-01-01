import crypto from 'node:crypto';
import { createSecurityAuditRecord } from '#src/constants/envelopes';
import { SECURITY_AUDIT_SEVERITIES } from '#src/constants/security';
import type { Middleware } from './types.ts';

function readCorrelationHeader(headers: Readonly<Record<string, string | undefined>>): string | null {
  for (const [k, v] of Object.entries(headers)) {
    const low = k.toLowerCase();
    if ((low === 'x-request-id' || low === 'x-correlation-id') && typeof v === 'string' && v.trim()) {
      return v.trim();
    }
  }
  return null;
}

/**
 * Propagates `x-request-id` across request context and response headers while emitting
 * redacted structured completion telemetry with latency bounds (RFC-003 §2.4).
 */
export function requestCorrelationMiddleware(): Middleware {
  return async function _requestCorrelationMiddleware(event, next) {
    const requestId = readCorrelationHeader(event.headers) ?? event.correlationId ?? crypto.randomUUID();
    const enriched = { ...event, correlationId: requestId };
    const startedAt = Date.now();

    const response = await next(enriched);
    const durationMs = Math.max(0, Date.now() - startedAt);

    event.dependencies.emitAudit(createSecurityAuditRecord({
      timestamp: new Date().toISOString(),
      correlationId: requestId,
      eventType: 'HTTP_REQUEST_COMPLETED',
      severity: response.statusCode >= 500
        ? SECURITY_AUDIT_SEVERITIES.HIGH
        : response.statusCode >= 400
          ? SECURITY_AUDIT_SEVERITIES.WARN
          : SECURITY_AUDIT_SEVERITIES.INFO,
      details: {
        method: event.method,
        path: event.path,
        statusCode: response.statusCode,
        durationMs,
      },
    }));

    return {
      ...response,
      headers: {
        ...response.headers,
        'x-request-id': requestId,
      },
    };
  };
}
