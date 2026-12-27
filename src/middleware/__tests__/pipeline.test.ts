import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SecurityDomainError } from '#src/errors/index';
import { createServices } from '#src/services/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { composePipeline, errorEnvelopeMiddleware, injectDependencies } from '../pipeline.ts';

describe('middleware/pipeline', () => {
  it('should translate SecurityDomainError into HTTP envelopes and rethrow unknown 5xx errors', async () => {
    const services = createServices(mockSecurityPlaneConfig());
    const domainPipeline = composePipeline(
      services,
      async () => {
        throw new SecurityDomainError('Unauthorized', 'INVALID_TOKEN', 'Bad token', 401);
      },
      [errorEnvelopeMiddleware()],
    );

    const domainRes = await domainPipeline({
      method: 'GET',
      path: '/test',
      headers: {},
      query: {},
      pathParams: {},
      body: null,
      correlationId: 'c1',
    });
    assert.equal(domainRes.statusCode, 401);
    assert.deepEqual(domainRes.body.data, { errorCode: 'INVALID_TOKEN' });

    const crashPipeline = composePipeline(
      services,
      async () => {
        throw new Error('DynamoDB socket timeout');
      },
      [errorEnvelopeMiddleware()],
    );

    await assert.rejects(
      () => crashPipeline({ method: 'GET', path: '/test', headers: {}, query: {}, pathParams: {}, body: null, correlationId: 'c2' }),
      { message: 'DynamoDB socket timeout' },
    );

    const injector = injectDependencies(services);
    const ok = await injector(
      { method: 'GET', path: '/', headers: {}, query: {}, pathParams: {}, body: null, correlationId: 'c3' },
      async (req) => ({ statusCode: 200, headers: {}, body: { code: 200, type: 'OK', message: req.dependencies.config.stage } }),
    );
    assert.equal(ok.body.message, 'test');
  });
});
