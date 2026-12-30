import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/securityFixtures';
import { createSecurityPlaneRouter } from '#src/router/securityPlaneRouter';
import { createServices } from '#src/services/index';
import type { HttpRequestEvent } from '#src/types/event';

function makeReq(
  method: string,
  path: string,
  body: Record<string, unknown> | null = null,
): HttpRequestEvent {
  return {
    method,
    path,
    headers: {},
    query: {},
    pathParams: {},
    body,
    correlationId: 'test-corr-1',
  };
}

describe('featureFlagController (via SecurityPlaneRouter)', () => {
  it('routes CRUD, evaluation, signature verification, and audit trail endpoints with no-store headers', async () => {
    const services = createServices(mockSecurityPlaneConfig(), { nowEpochSec: () => 1_700_000_000 });
    const router = createSecurityPlaneRouter(services);

    const putFlag = await router(
      makeReq('PUT', '/v1/config/flags/player.fast_start', {
        valueType: 'boolean',
        defaultValue: false,
        enabled: true,
        channelDefaults: { canary: true },
      }),
    );
    assert.equal(putFlag.statusCode, 200);
    assert.equal(putFlag.headers['cache-control'], 'no-store');

    const listFlags = await router(makeReq('GET', '/v1/config/flags'));
    assert.equal(listFlags.statusCode, 200);

    const putConfig = await router(
      makeReq('PUT', '/v1/config/remote/player.buffer', {
        namespace: 'player',
        releaseChannel: 'canary',
        payload: { targetBufferSec: 12 },
      }),
    );
    assert.equal(putConfig.statusCode, 200);

    const evalRes = await router(
      makeReq('POST', '/v1/config/evaluate', { releaseChannel: 'canary', userId: 'u-1' }),
    );
    assert.equal(evalRes.statusCode, 200);

    const bundle = evalRes.body.data;
    assert.ok(typeof bundle === 'object' && bundle !== null && !Array.isArray(bundle));
    const verifyRes = await router(
      makeReq('POST', '/v1/config/verify', Object.fromEntries(Object.entries(bundle))),
    );
    assert.equal(verifyRes.statusCode, 200);

    const auditRes = await router(makeReq('GET', '/v1/config/audit/player.fast_start'));
    assert.equal(auditRes.statusCode, 200);

    const badPut = await router(makeReq('PUT', '/v1/config/flags/player.bad', { valueType: 'boolean' }));
    assert.equal(badPut.statusCode, 400);
  });
});
