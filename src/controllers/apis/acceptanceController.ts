import { DEFAULT_ACCEPTANCE_POLICY } from '#src/acceptance/defaults';
import { createSuccessfulResponse } from '#src/constants/envelopes';
import type { RequestWithDependencies } from '#src/middleware/types';
import type { HttpResponse } from '#src/types/event';

/**
 * Returns the canonical service-acceptance verification floor policy (`GET /v1/ops/acceptance/floor`).
 */
export async function getAcceptanceFloorController(_event: RequestWithDependencies): Promise<HttpResponse> {
  return createSuccessfulResponse('Service acceptance verification floor', DEFAULT_ACCEPTANCE_POLICY, 200, {
    'cache-control': 'no-store',
  });
}
