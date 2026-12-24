import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { SecurityPlaneStack } from '../dist/infra/securityPlaneStack.js';

const ROOT = path.resolve(import.meta.dirname, '..');

function extractOpenApiRouteKeys(yamlText: string): Set<string> {
  const keys = new Set<string>();
  let currentPath: string | null = null;
  let inPaths = false;

  for (const line of yamlText.split('\n')) {
    if (/^paths:\s*$/.test(line)) {
      inPaths = true;
      continue;
    }
    if (inPaths && /^\S/.test(line)) {
      inPaths = false;
      currentPath = null;
      continue;
    }
    if (!inPaths) continue;

    const pathMatch = line.match(/^  (\/[^:\s]+):\s*$/);
    if (pathMatch) {
      currentPath = pathMatch[1] ?? null;
      continue;
    }

    const methodMatch = line.match(/^    (get|post|put|patch|delete|head|options):\s*$/);
    if (methodMatch && methodMatch[1] && currentPath) {
      keys.add(`${methodMatch[1].toUpperCase()} ${currentPath}`);
    }
  }

  return keys;
}

describe('OpenAPI 3.1 Contract Parity (RFC-003 §2.6)', () => {
  it('should declare every synthesized AWS API Gateway HTTP API route in open-api.yaml or ott-open-api.yaml with zero drift', () => {
    const app = new cdk.App();
    const stack = new SecurityPlaneStack(app, 'OpenApiParityStack', {
      stage: 'dev',
      githubOrg: 'openclient',
      githubRepo: 'openclient-security-plane',
      githubOwnerId: '123456789',
      githubRepoId: '987654321',
      allowedBranch: 'main',
    });

    const template = Template.fromStack(stack);
    const routeResources = Object.values(template.findResources('AWS::ApiGatewayV2::Route')) as Array<{
      Properties: { RouteKey: string };
    }>;
    const cdkRouteKeys = new Set<string>(routeResources.map((r) => r.Properties.RouteKey));

    const securityYaml = fs.readFileSync(path.join(ROOT, 'open-api.yaml'), 'utf8');
    const ottYaml = fs.readFileSync(path.join(ROOT, 'ott-open-api.yaml'), 'utf8');
    const documentedKeys = new Set([
      ...extractOpenApiRouteKeys(securityYaml),
      ...extractOpenApiRouteKeys(ottYaml),
    ]);

    const missingInOpenApi = [...cdkRouteKeys].filter((k) => !documentedKeys.has(k));
    const missingInCdk = [...documentedKeys].filter((k) => !cdkRouteKeys.has(k));

    assert.deepEqual(missingInOpenApi, [], `Routes deployed in CDK but missing from OpenAPI specs: ${missingInOpenApi.join(', ')}`);
    assert.deepEqual(missingInCdk, [], `Routes in OpenAPI specs but missing from CDK stack: ${missingInCdk.join(', ')}`);
    assert.equal(documentedKeys.size, 43);
  });
});
