import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createServices } from '#src/services/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { startLocalWireServer } from '../createLocalWireServer.ts';

describe('createLocalWireServer', () => {
  it('should serve /healthz and reject non-object or malformed JSON bodies cleanly', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const handle = await startLocalWireServer(services, 0);

    try {
      const health = await fetch(`${handle.baseUrl}/healthz`);
      assert.equal(health.status, 200);

      const badArray = await fetch(`${handle.baseUrl}/v1/device-auth/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '[1,2,3]',
      });
      assert.equal(badArray.status, 400);

      const badJson = await fetch(`${handle.baseUrl}/v1/device-auth/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{invalid',
      });
      assert.equal(badJson.status, 400);
    } finally {
      await handle.close();
    }
  });
});
