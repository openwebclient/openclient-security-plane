import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { DEPLOYMENT_DEFAULTS, SecurityPlaneStack } from '#infra/index';
import {
  createGeneratedAcceptanceClient,
  createServices,
  evaluateServiceAcceptance,
  runAcceptanceLoadProbe,
  SECURITY_PLANE_ROUTE_SPECS,
  serializeAcceptanceReport,
  startLocalWireServer,
  verifyOpenApiContractFloor,
} from '#src/index';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/index';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('Service Acceptance Template & Verification Floor Integration (#50)', () => {
  it('passes OpenAPI parity, generated client, alarms-as-code, and p95 latency budgets end-to-end', async () => {
    const openApiYaml = fs.readFileSync(path.join(ROOT, 'open-api.yaml'), 'utf8');
    const parity = verifyOpenApiContractFloor(openApiYaml, SECURITY_PLANE_ROUTE_SPECS);
    assert.equal(parity.passed, true);

    const app = new cdk.App();
    const stack = new SecurityPlaneStack(app, 'AcceptanceTemplateE2EStack', {
      stage: 'dev',
      stackPrefix: DEPLOYMENT_DEFAULTS.stackPrefix,
      githubOrg: DEPLOYMENT_DEFAULTS.githubOrg,
      githubRepo: DEPLOYMENT_DEFAULTS.githubRepo,
      githubOwnerId: DEPLOYMENT_DEFAULTS.githubOwnerId,
      githubRepoId: DEPLOYMENT_DEFAULTS.githubRepoId,
      lambdaCodeAssetPath: path.join(ROOT, 'src'),
    });
    const template = Template.fromStack(stack);
    const alarmCount = Object.keys(template.findResources('AWS::CloudWatch::Alarm')).length;
    assert.ok(alarmCount >= 4);

    const services = createServices(mockSecurityPlaneConfig());
    const server = await startLocalWireServer(services, 0);

    try {
      const client = createGeneratedAcceptanceClient(server.baseUrl);
      const floorRes = await client.getAcceptanceFloor();
      assert.equal(floorRes.status, 200);

      const crudLoad = await runAcceptanceLoadProbe({
        operation: 'POST /v1/device-auth/start',
        url: `${server.baseUrl}/v1/device-auth/start`,
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ deviceId: 'acceptance-e2e-tv' }),
        iterations: 25,
        concurrency: 5,
      });

      const entitlementLoad = await runAcceptanceLoadProbe({
        operation: 'GET /v1/ops/acceptance/floor',
        url: `${server.baseUrl}/v1/ops/acceptance/floor`,
        method: 'GET',
        iterations: 25,
        concurrency: 5,
      });

      const report = evaluateServiceAcceptance({
        openApiYaml,
        registeredRoutes: SECURITY_PLANE_ROUTE_SPECS,
        generatedClientOk: true,
        storageIntegrationOk: true,
        handlerBranchCoveragePct: 92,
        alarmCount,
        iamWildcardViolations: 0,
        crudLoad,
        entitlementLoad,
        generatedAt: '2026-12-30T00:00:00.000Z',
      });

      assert.equal(report.passed, true);
      assert.ok(crudLoad.p95Ms < 200);
      assert.ok(entitlementLoad.p95Ms < 80);
      assert.ok(serializeAcceptanceReport(report).includes('"schemaVersion": "1.0.0"'));
    } finally {
      await server.close();
    }
  });
});
