import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { DEFAULT_ACCEPTANCE_POLICY } from '#src/acceptance/index';
import { createServices } from '#src/services/index';
import { getAcceptanceFloorController } from '../acceptanceController.ts';

describe('acceptanceController', () => {
  it('returns the canonical service acceptance verification floor with no-store cache header', async () => {
    const response = await getAcceptanceFloorController({
      method: 'GET',
      path: '/v1/ops/acceptance/floor',
      headers: {},
      query: {},
      pathParams: {},
      body: null,
      correlationId: 'test-corr-id',
      dependencies: createServices(mockSecurityPlaneConfig()),
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.deepEqual(response.body['data'], DEFAULT_ACCEPTANCE_POLICY);
  });
});
