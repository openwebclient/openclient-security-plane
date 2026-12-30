import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createGeneratedAcceptanceClient,
  extractOpenApiOperations,
  verifyOpenApiContractFloor,
  type FetchLike,
} from '../openApiClientTemplate.ts';

const SAMPLE_YAML = `
openapi: 3.1.0
paths:
  /v1/ops/acceptance/floor:
    get:
      summary: Floor
  /healthz:
    get:
      summary: Health
components: {}
`;

describe('openApiClientTemplate', () => {
  it('extracts sorted OpenAPI operations and detects contract drift', () => {
    const ops = extractOpenApiOperations(SAMPLE_YAML);
    assert.deepEqual(ops, [
      { method: 'GET', path: '/healthz' },
      { method: 'GET', path: '/v1/ops/acceptance/floor' },
    ]);

    const clean = verifyOpenApiContractFloor(SAMPLE_YAML, ops);
    assert.equal(clean.passed, true);
    assert.deepEqual(clean.missingInSpec, []);
    assert.deepEqual(clean.missingInRouter, []);

    const drift = verifyOpenApiContractFloor(SAMPLE_YAML, [{ method: 'GET', path: '/healthz' }]);
    assert.equal(drift.passed, false);
    assert.deepEqual(drift.missingInRouter, ['GET /v1/ops/acceptance/floor']);
  });

  it('invokes OpenAPI-first generated client endpoints with typed headers', async () => {
    const calls: Array<{ url: string; method?: string; headers?: Record<string, string> }> = [];
    const fakeFetch: FetchLike = async (url, init) => {
      calls.push({
        url,
        ...(init?.method ? { method: init.method } : {}),
        ...(init?.headers ? { headers: init.headers } : {}),
      });

      return { status: 200, json: async () => ({ ok: true }) };
    };

    const client = createGeneratedAcceptanceClient('http://127.0.0.1:4190/', fakeFetch);
    await client.healthz();
    await client.getJwks();
    await client.getAcceptanceFloor();
    await client.startDeviceAuth('tv-1');
    await client.authorizePlayback('jwt-token', 'movie-1');

    assert.equal(calls.length, 5);
    assert.equal(calls[0]?.url, 'http://127.0.0.1:4190/healthz');
    assert.equal(calls[3]?.headers?.['content-type'], 'application/json');
    assert.equal(calls[4]?.headers?.['authorization'], 'Bearer jwt-token');
  });
});
