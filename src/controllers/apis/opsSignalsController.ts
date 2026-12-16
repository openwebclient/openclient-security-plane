import { createFailedResponse, createSuccessfulResponse } from '../../constants/envelopes.ts';
import type { RequestWithDependencies } from '../../middleware/pipeline.ts';
import { OPS_SIGNALS_LIMITS } from '../../services/opsSignalsService.ts';
import type { HttpResponse } from '../../types/event.ts';

/**
 * Ingests a batched, ad-blocker-proof operational signal payload (`POST /v1/ops/signals`)
 * and emits AWS CloudWatch Embedded Metric Format (EMF) structured logs.
 */
export async function ingestOpsSignalsController(event: RequestWithDependencies): Promise<HttpResponse> {
  const body = event.body;
  if (!body || !Array.isArray(body.events)) {
    return createFailedResponse('Invalid Request', 'Field "events" must be a JSON array.', 400);
  }

  const approxBytes = Buffer.byteLength(JSON.stringify(body), 'utf8');
  if (approxBytes > OPS_SIGNALS_LIMITS.maxPayloadBytes) {
    return createFailedResponse(
      'Payload Too Large',
      `Signal batch exceeds ${OPS_SIGNALS_LIMITS.maxPayloadBytes} byte ceiling.`,
      413,
    );
  }

  const result = event.dependencies.opsSignalsService.ingestBatch({
    app: typeof body.app === 'string' ? body.app : undefined,
    targetId: typeof body.targetId === 'string' ? body.targetId : undefined,
    sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
    events: body.events as ReadonlyArray<Record<string, unknown>>,
  });

  return createSuccessfulResponse('Operational signals accepted', result, 202);
}

/**
 * Returns bounded live rollups of ingested operational signals (`GET /v1/ops/signals/summary`).
 */
export async function getOpsSignalsSummaryController(event: RequestWithDependencies): Promise<HttpResponse> {
  const summary = event.dependencies.opsSignalsService.getSummary();

  return createSuccessfulResponse('Operational signals summary', summary, 200, {
    'cache-control': 'no-store',
  });
}
