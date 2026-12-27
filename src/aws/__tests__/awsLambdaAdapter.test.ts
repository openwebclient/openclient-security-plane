import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createServices } from '#src/services/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import {
  adaptApiGatewayV2Event,
  createHttpApiLambdaHandler,
  createSnsRefreshLambdaHandler,
} from '../awsLambdaAdapter.ts';

describe('awsLambdaAdapter', () => {
  describe('adaptApiGatewayV2Event', () => {
    it('should normalize headers, path parameters, query strings, and fallback correlation ID', () => {
      const adapted = adaptApiGatewayV2Event({
        rawPath: '/v1/vault/tokens/trakt/status',
        headers: { 'X-Correlation-Id': 'corr-v2' },
        queryStringParameters: { userId: 'u-1' },
        pathParameters: { provider: 'trakt', ignored: undefined },
        requestContext: { http: { method: 'get' } },
      });

      assert.equal(adapted.method, 'GET');
      assert.equal(adapted.path, '/v1/vault/tokens/trakt/status');
      assert.equal(adapted.correlationId, 'corr-v2');
      assert.deepEqual(adapted.pathParams, { provider: 'trakt' });
      assert.deepEqual(adapted.query, { userId: 'u-1' });
    });
  });

  describe('createHttpApiLambdaHandler', () => {
    it('should route API Gateway v2 events through Middleware-DI and reject invalid JSON with 400', async () => {
      const services = createServices(mockSecurityPlaneConfig());
      const handler = createHttpApiLambdaHandler(services);

      const health = await handler({
        rawPath: '/healthz',
        requestContext: { requestId: 'req-1', http: { method: 'GET', path: '/healthz' } },
      });
      assert.equal(health.statusCode, 200);
      assert.equal(JSON.parse(health.body).data.status, 'healthy');

      const started = await handler({
        rawPath: '/v1/device-auth/start',
        headers: { 'Content-Type': 'application/json' },
        body: Buffer.from(JSON.stringify({ deviceId: 'tv-living-room', clientClass: 'smart-tv' })).toString('base64'),
        isBase64Encoded: true,
        requestContext: { requestId: 'req-2', http: { method: 'POST', path: '/v1/device-auth/start' } },
      });
      assert.equal(started.statusCode, 201);
      assert.ok(JSON.parse(started.body).data.deviceCode);

      const badJson = await handler({
        rawPath: '/v1/device-auth/start',
        body: '{invalid-json',
        requestContext: { http: { method: 'POST' } },
      });
      assert.equal(badJson.statusCode, 400);
      assert.equal(badJson.headers['cache-control'], 'no-store');
      assert.equal(JSON.parse(badJson.body).type, 'Invalid Request');
    });

    it('should reject oversized plain and base64 payloads exceeding 64KB with 413 and cache-control: no-store', async () => {
      const services = createServices(mockSecurityPlaneConfig());
      const handler = createHttpApiLambdaHandler(services);
      const oversized = JSON.stringify({ deviceId: 'x'.repeat(70 * 1024) });

      const plainRes = await handler({
        rawPath: '/v1/device-auth/start',
        body: oversized,
        requestContext: { http: { method: 'POST' } },
      });
      assert.equal(plainRes.statusCode, 413);
      assert.equal(plainRes.headers['cache-control'], 'no-store');

      const base64Res = await handler({
        rawPath: '/v1/device-auth/start',
        body: Buffer.from(oversized, 'utf8').toString('base64'),
        isBase64Encoded: true,
        requestContext: { http: { method: 'POST' } },
      });
      assert.equal(base64Res.statusCode, 413);
      assert.equal(base64Res.headers['cache-control'], 'no-store');
    });
  });

  describe('createSnsRefreshLambdaHandler', () => {
    it('should refresh valid SNS partner records and isolate failing siblings in one batch', async () => {
      const services = createServices(mockSecurityPlaneConfig());
      await services.oauthVaultService.storePartnerToken(
        'user-sns-1',
        {
          provider: 'discord',
          accessToken: 'at-1',
          refreshToken: 'rt-1',
          expiresAtEpochSec: Math.floor(Date.now() / 1000) + 3600,
          scope: 'presence:write',
        },
        'corr-sns-1',
      );

      const snsHandler = createSnsRefreshLambdaHandler(services);
      const result = await snsHandler({
        Records: [
          { Sns: { MessageId: 'm-1', Message: JSON.stringify({ userId: 'user-sns-1', provider: 'discord' }) } },
          { Sns: { MessageId: 'm-2', Message: JSON.stringify({ userId: 'missing-user', provider: 'discord' }) } },
          { Sns: { MessageId: 'm-3', Message: JSON.stringify({ ignored: true }) } },
        ],
      });

      assert.equal(result.refreshed, 1);
      assert.equal(result.failed.length, 1);
    });
  });
});
