import { createFailedResponse, createSuccessfulResponse } from '#src/constants/envelopes';
import { HTTP_STATUS } from '#src/constants/httpStatus';
import type { RequestWithDependencies } from '#src/middleware/types';
import { OPS_SIGNALS_LIMITS } from '#src/services/opsSignalsService';
import type { HttpResponse } from '#src/types/event';

function isRecordEntry(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Ingests a batched, ad-blocker-proof operational signal payload (`POST /v1/ops/signals`)
 * and emits AWS CloudWatch Embedded Metric Format (EMF) structured logs.
 */
export async function ingestOpsSignalsController(event: RequestWithDependencies): Promise<HttpResponse> {
  const body = event.body;
  const rawEvents = body?.['events'];
  if (!body || !Array.isArray(rawEvents)) {
    return createFailedResponse('Invalid Request', 'Field "events" must be a JSON array.', HTTP_STATUS.BAD_REQUEST);
  }

  const approxBytes = Buffer.byteLength(JSON.stringify(body), 'utf8');
  if (approxBytes > OPS_SIGNALS_LIMITS.maxPayloadBytes) {
    return createFailedResponse(
      'Payload Too Large',
      `Signal batch exceeds ${OPS_SIGNALS_LIMITS.maxPayloadBytes} byte ceiling.`,
      HTTP_STATUS.PAYLOAD_TOO_LARGE,
    );
  }

  const rawApp = body['app'];
  const rawTargetId = body['targetId'];
  const rawSessionId = body['sessionId'];

  const result = event.dependencies.opsSignalsService.ingestBatch({
    ...(typeof rawApp === 'string' ? { app: rawApp } : {}),
    ...(typeof rawTargetId === 'string' ? { targetId: rawTargetId } : {}),
    ...(typeof rawSessionId === 'string' ? { sessionId: rawSessionId } : {}),
    events: rawEvents.filter(isRecordEntry),
  });

  return createSuccessfulResponse('Operational signals accepted', result, HTTP_STATUS.ACCEPTED);
}

/**
 * Returns bounded live rollups of ingested operational signals (`GET /v1/ops/signals/summary`).
 */
export async function getOpsSignalsSummaryController(event: RequestWithDependencies): Promise<HttpResponse> {
  const summary = event.dependencies.opsSignalsService.getSummary();

  return createSuccessfulResponse('Operational signals summary', summary, HTTP_STATUS.OK, {
    'cache-control': 'no-store',
  });
}
