import { createFailedResponse, createSuccessfulResponse } from '#src/constants/envelopes';
import { IngestProbeError } from '#src/ingestProbe/index';
import type { RequestWithDependencies } from '#src/middleware/types';
import type { HttpResponse } from '#src/types/event';

function mapIngestProbeError(err: unknown): HttpResponse {
  if (err instanceof IngestProbeError) {
    return createFailedResponse(err.code, err.message, err.statusCode);
  }
  throw err;
}

/**
 * Probes ffprobe JSON output and validates container/codec/bitrate/loudness/caption policy
 * (`POST /v1/ingest/probe/validate`).
 */
export async function validateIngestProbeController(
  event: RequestWithDependencies,
): Promise<HttpResponse> {
  if (!event.body) {
    return createFailedResponse('INGEST_PROBE_INVALID_INPUT', 'JSON request body is required.', 400);
  }

  try {
    const result = await event.dependencies.ingestProbeService.probeAndValidate(event.body);
    return createSuccessfulResponse('Media probe and policy validation passed', result, 200);
  } catch (err) {
    return mapIngestProbeError(err);
  }
}

/**
 * Retrieves a persisted media probe and policy validation record
 * (`GET /v1/ingest/probe/{tenantId}/{assetId}`).
 */
export async function getIngestProbeController(
  event: RequestWithDependencies,
): Promise<HttpResponse> {
  const tenantId = event.pathParams['tenantId'] ?? '';
  const assetId = event.pathParams['assetId'] ?? '';
  if (!tenantId || !assetId) {
    return createFailedResponse('INGEST_PROBE_INVALID_INPUT', 'tenantId and assetId path parameters are required.', 400);
  }

  const record = await event.dependencies.ingestProbeService.getProbeRecord(tenantId, assetId);
  if (!record) {
    return createFailedResponse('INGEST_PROBE_ASSET_NOT_FOUND', `Probe record for asset "${assetId}" not found.`, 404);
  }

  return createSuccessfulResponse('Media probe record retrieved', record, 200, {
    'cache-control': 'no-store',
  });
}
