import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { UpstreamOAuthError } from '#src/errors/index';
import { createServices } from '#src/services/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { handleTtlRefreshStreamController } from '../ttlRefreshController.ts';

describe('ttlRefreshController', () => {
  it('should return an empty report when records are empty', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const report = await handleTtlRefreshStreamController({ correlationId: 'c-empty', records: [] }, services);

    assert.deepEqual(report, { refreshed: 0, failed: [] });
  });

  it('should isolate failing records from healthy siblings in one batch', async () => {
    const services = createServices(mockSecurityPlaneConfig({ maxRefreshRetries: 1 }), {
      upstreamOAuth: {
        async refreshToken(provider) {
          if (provider === 'rate-limited') throw new UpstreamOAuthError(429, 'rate_limited', 'Slow down');
          return { accessToken: 'ok-at', refreshToken: 'ok-rt', expiresInSec: 3600, scope: 'read' };
        },
      },
    });

    await services.oauthVaultService.storePartnerToken(
      'u-1',
      { provider: 'healthy', accessToken: 'a', refreshToken: 'r', scope: 'read', expiresAtEpochSec: Math.floor(Date.now() / 1000) + 1000 },
      'c-1',
    );
    await services.oauthVaultService.storePartnerToken(
      'u-1',
      { provider: 'rate-limited', accessToken: 'a', refreshToken: 'r', scope: 'read', expiresAtEpochSec: Math.floor(Date.now() / 1000) + 1000 },
      'c-2',
    );

    const batch = await handleTtlRefreshStreamController(
      {
        correlationId: 'c-batch',
        records: [
          { userId: 'u-1', provider: 'healthy' },
          { userId: 'u-1', provider: 'rate-limited' },
        ],
      },
      services,
    );

    assert.equal(batch.refreshed, 1);
    assert.equal(batch.failed.length, 1);
  });
});
