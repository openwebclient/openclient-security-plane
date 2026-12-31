import { createFailedResponse, createSuccessfulResponse } from '#src/constants/envelopes';
import { IngestIntakeError } from '#src/ingestIntake/index';
import type { RequestWithDependencies } from '#src/middleware/types';
import type { HttpResponse } from '#src/types/event';

function mapIngestIntakeError(err: unknown): HttpResponse {
  if (err instanceof IngestIntakeError) {
    return createFailedResponse(err.code, err.message, err.statusCode);
  }
  throw err;
}

/**
 * Initiates an idempotent ingestion upload and returns a content-addressed presigned PUT grant
 * (`POST /v1/ingest/intake`).
 */
export async function submitIngestIntakeController(
  event: RequestWithDependencies,
): Promise<HttpResponse> {
  if (!event.body) {
    return createFailedResponse('INGEST_INTAKE_INVALID_INPUT', 'JSON request body is required.', 400);
  }

  try {
    const result = await event.dependencies.ingestIntakeService.submitUpload(event.body);
    return createSuccessfulResponse(
      result.deduplicated ? 'Ingestion intake deduplicated' : 'Ingestion intake accepted',
      result,
      result.deduplicated ? 200 : 201,
    );
  } catch (err) {
    return mapIngestIntakeError(err);
  }
}

/**
 * Verifies uploaded checksum, magic bytes, and malware scan outcome (`POST /v1/ingest/intake/{tenantId}/{assetId}/finalize`).
 */
export async function finalizeIngestIntakeController(
  event: RequestWithDependencies,
): Promise<HttpResponse> {
  if (!event.body) {
    return createFailedResponse('INGEST_INTAKE_INVALID_INPUT', 'JSON request body is required.', 400);
  }

  const tenantId = event.pathParams['tenantId'] ?? '';
  const assetId = event.pathParams['assetId'] ?? '';

  try {
    const result = await event.dependencies.ingestIntakeService.finalizeUpload({
      ...event.body,
      tenantId,
      assetId,
    });
    return createSuccessfulResponse('Ingestion upload verified', result, 200);
  } catch (err) {
    return mapIngestIntakeError(err);
  }
}

/**
 * Retrieves an ingestion intake manifest record (`GET /v1/ingest/intake/{tenantId}/{assetId}`).
 */
export async function getIngestManifestController(
  event: RequestWithDependencies,
): Promise<HttpResponse> {
  const tenantId = event.pathParams['tenantId'] ?? '';
  const assetId = event.pathParams['assetId'] ?? '';
  if (!tenantId || !assetId) {
    return createFailedResponse('INGEST_INTAKE_INVALID_INPUT', 'tenantId and assetId path parameters are required.', 400);
  }

  const manifest = await event.dependencies.ingestIntakeService.getManifest(tenantId, assetId);
  if (!manifest) {
    return createFailedResponse('INGEST_INTAKE_ASSET_NOT_FOUND', `Asset "${assetId}" not found.`, 404);
  }

  return createSuccessfulResponse('Ingestion manifest retrieved', manifest, 200, {
    'cache-control': 'no-store',
  });
}
