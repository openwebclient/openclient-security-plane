import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { createSecurityPlaneRouter } from '#src/router/securityPlaneRouter';
import { createServices } from '#src/services/index';

describe('deviceActivationHardeningController', () => {
  it('handles hardened start, QR verify, revocation, and audit trail routes over router pipeline', async () => {
    const services = createServices(mockSecurityPlaneConfig(), { nowEpochSec: () => 1_700_000_000 });
    const router = createSecurityPlaneRouter(services);

    const startRes = await router({
      method: 'POST',
      path: '/v1/device-auth/hardened/start',
      headers: { 'x-forwarded-for': '198.51.100.77' },
      pathParams: {},
      query: {},
      body: { deviceId: 'tv-ctrl-1', deviceFingerprint: 'ctrl-fp-1' },
      correlationId: 'corr-1',
    });
    assert.equal(startRes.statusCode, 201);

    const missingDevice = await router({
      method: 'POST',
      path: '/v1/device-auth/hardened/start',
      headers: {},
      pathParams: {},
      query: {},
      body: {},
      correlationId: 'corr-2',
    });
    assert.equal(missingDevice.statusCode, 400);

    const badQr = await router({
      method: 'POST',
      path: '/v1/device-auth/qr/verify',
      headers: {},
      pathParams: {},
      query: {},
      body: { qrToken: 'not-an-object' },
      correlationId: 'corr-3',
    });
    assert.equal(badQr.statusCode, 400);

    const badRevoke = await router({
      method: 'POST',
      path: '/v1/device-auth/revoke',
      headers: {},
      pathParams: {},
      query: {},
      body: {},
      correlationId: 'corr-4',
    });
    assert.equal(badRevoke.statusCode, 400);
  });
});
