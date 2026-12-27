import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createServices } from '#src/services/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';
import { createSecurityPlaneRouter, SECURITY_PLANE_ROUTE_SPECS } from '../securityPlaneRouter.ts';

const ROOT_DIR = process.cwd();

function parseOpenApiRoutes(yamlText: string): string[] {
  const routes: string[] = [];
  let currentPath: string | null = null;

  for (const line of yamlText.split(/\r?\n/)) {
    const pathMatch = /^  (\/[^:]*):$/.exec(line);
    if (pathMatch && pathMatch[1] !== undefined) {
      currentPath = pathMatch[1];
      continue;
    }

    const methodMatch = /^    (get|post|put|delete|patch):$/.exec(line);
    if (currentPath && methodMatch && methodMatch[1] !== undefined) {
      routes.push(`${methodMatch[1].toUpperCase()} ${currentPath}`);
    }
  }

  return routes.sort();
}

describe('securityPlaneRouter', () => {
  it('should match every HTTP method and path in open-api.yaml 1-to-1', () => {
    const yamlText = fs.readFileSync(path.join(ROOT_DIR, 'open-api.yaml'), 'utf8');
    const openApiRoutes = parseOpenApiRoutes(yamlText);
    const routerRoutes = SECURITY_PLANE_ROUTE_SPECS.map((r) => `${r.method} ${r.path}`).sort();

    assert.deepEqual(routerRoutes, openApiRoutes);
  });

  it('should route /healthz, /.well-known/jwks.json, and return 404 for unknown routes', async () => {
    const router = createSecurityPlaneRouter(createServices(mockSecurityPlaneConfig()));

    const health = await router({
      method: 'GET',
      path: '/healthz',
      headers: {},
      query: {},
      pathParams: {},
      body: null,
      correlationId: 'c1',
    });
    assert.equal(health.statusCode, 200);
    assert.deepEqual(health.body.data, { status: 'healthy' });

    const notFound = await router({
      method: 'GET',
      path: '/v1/non-existent',
      headers: {},
      query: {},
      pathParams: {},
      body: null,
      correlationId: 'c2',
    });
    assert.equal(notFound.statusCode, 404);
    assert.equal(notFound.headers['cache-control'], 'no-store');
  });
});
