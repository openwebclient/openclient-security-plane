import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { createSecurityPlaneRouter } from '#src/router/securityPlaneRouter';
import { createServices } from '#src/services/index';
import type { HttpRequestEvent } from '#src/types/event';

function req(method: string, path: string, body: Record<string, unknown> | null = null): HttpRequestEvent {
  return { method, path, headers: {}, query: {}, pathParams: {}, body, correlationId: 'corr-profile-test' };
}

describe('profilePreferences controllers via router', () => {
  it('routes all 10 profile & preferences endpoints through Middleware-DI', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const router = createSecurityPlaneRouter(services);

    const createRes = await router(req('POST', '/v1/profiles', {
      accountId: 'acct-ctrl',
      displayName: 'Ctrl User',
      maturityRating: 'PG',
      pin: '1357',
    }));
    assert.equal(createRes.statusCode, 201);
    const profileId = String((createRes.body.data as { profileId: string }).profileId);

    const listRes = await router(req('GET', '/v1/profiles/acct-ctrl'));
    assert.equal(listRes.statusCode, 200);

    const getRes = await router(req('GET', `/v1/profiles/acct-ctrl/${profileId}`));
    assert.equal(getRes.statusCode, 200);

    const patchRes = await router(req('PATCH', `/v1/profiles/acct-ctrl/${profileId}`, { locale: 'de-DE' }));
    assert.equal(patchRes.statusCode, 200);

    const pinRes = await router(req('PUT', `/v1/profiles/acct-ctrl/${profileId}/pin`, { currentPin: '1357', newPin: '2468' }));
    assert.equal(pinRes.statusCode, 200);

    const verifyFail = await router(req('POST', `/v1/profiles/acct-ctrl/${profileId}/pin/verify`, { pin: '0000' }));
    assert.equal(verifyFail.statusCode, 403);

    const ratingRes = await router(req('POST', `/v1/profiles/acct-ctrl/${profileId}/ratings/check`, {
      contentRating: 'TV-MA',
      pin: '2468',
    }));
    assert.equal(ratingRes.statusCode, 200);

    const prefsGet = await router(req('GET', `/v1/profiles/acct-ctrl/${profileId}/preferences`));
    assert.equal(prefsGet.statusCode, 200);

    const prefsPut = await router(req('PUT', `/v1/profiles/acct-ctrl/${profileId}/preferences`, {
      captionsEnabled: true,
      expectedRevision: 0,
    }));
    assert.equal(prefsPut.statusCode, 200);

    const delRes = await router(req('DELETE', `/v1/profiles/acct-ctrl/${profileId}`));
    assert.equal(delRes.statusCode, 200);
  });
});
