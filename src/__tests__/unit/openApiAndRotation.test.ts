import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { PublicJwk } from '../../../dist/src/crypto/index.js';
import { createLocalKmsCryptoProvider, signJwt, verifyJwt } from '../../../dist/src/crypto/index.js';
import { createSecurityPlaneRouter, SECURITY_PLANE_ROUTE_SPECS } from '../../../dist/src/router/index.js';
import { createServices } from '../../../dist/src/services/index.js';
import type { SecurityPlaneConfig } from '../../../dist/src/types/index.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function buildConfig(overrides: Partial<SecurityPlaneConfig> = {}): SecurityPlaneConfig {
  return {
    stage: 'test',
    issuer: 'https://auth.test.openclient.local',
    audience: 'openclient-media',
    verificationUri: 'https://app.test.openclient.local/activate',
    cloudfrontDomain: 'https://media.test.openclient.local',
    cloudfrontKeyPairId: 'KTEST123',
    tableName: 'openclient-security-plane-test',
    signingKeyId: 'alias/openclient-jwt-v2',
    vaultKeyId: 'alias/openclient-vault',
    deviceCodeTtlSec: 300,
    accessTokenTtlSec: 600,
    refreshTokenTtlSec: 86400,
    leaseTtlSec: 120,
    playbackTokenTtlSec: 600,
    oauthRefreshBufferSec: 300,
    maxRefreshRetries: 3,
    ...overrides,
  };
}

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

describe('RFC-001 v2.4 & RFC-003 v1.1 Contract Invariants', () => {
  describe('OpenAPI route parity (RFC-001 §6.6)', () => {
    it('should match every HTTP method and path in open-api.yaml 1-to-1 with declared router routes', () => {
      const yamlText = fs.readFileSync(path.join(ROOT_DIR, 'open-api.yaml'), 'utf8');
      const openApiRoutes = parseOpenApiRoutes(yamlText);
      const routerRoutes = SECURITY_PLANE_ROUTE_SPECS.map((r) => `${r.method} ${r.path}`).sort();

      assert.deepEqual(routerRoutes, openApiRoutes);
    });
  });

  describe('JWKS multi-key kid rotation (RFC-003 §2.2)', () => {
    it('should publish overlapping active and retiring keys on /.well-known/jwks.json and verify retiring kid tokens', async () => {
      const retiring = createLocalKmsCryptoProvider('alias/openclient-jwt-v1', 'alias/openclient-vault');
      const active = createLocalKmsCryptoProvider('alias/openclient-jwt-v2', 'alias/openclient-vault', {
        retiringProviders: [retiring],
      });

      const oldToken = await signJwt({ sub: 'user-1', iat: 1000, exp: 1600 }, retiring);
      const verifiedOld = await verifyJwt(oldToken, active, 1200);
      assert.ok(verifiedOld);
      assert.equal(verifiedOld.header.kid, 'alias/openclient-jwt-v1');

      const services = createServices(buildConfig(), { crypto: active });
      const router = createSecurityPlaneRouter(services);
      const jwksResp = await router({
        method: 'GET',
        path: '/.well-known/jwks.json',
        headers: {},
        query: {},
        pathParams: {},
        body: null,
        correlationId: 'corr-jwks',
      });

      assert.equal(jwksResp.statusCode, 200);
      assert.ok(jwksResp.body.data !== null && typeof jwksResp.body.data === 'object' && 'keys' in jwksResp.body.data);
      const jwksData = jwksResp.body.data as { keys: ReadonlyArray<PublicJwk> };
      const kids = jwksData.keys.map((k) => k.kid);
      assert.deepEqual(kids, ['alias/openclient-jwt-v2', 'alias/openclient-jwt-v1']);
    });
  });

  describe('Short-lived JWT TTL ceiling (RFC-003 §2.2)', () => {
    it('should reject accessTokenTtlSec or playbackTokenTtlSec exceeding 900 seconds at startup', () => {
      assert.throws(() => createServices(buildConfig({ accessTokenTtlSec: 901 })), TypeError);
      assert.throws(() => createServices(buildConfig({ playbackTokenTtlSec: 1800 })), TypeError);
    });
  });
});
