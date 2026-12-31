import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { BEX_ERROR_CODE_LIST } from '#contracts/index';
import { DEPLOYMENT_DEFAULTS, SecurityPlaneStack } from '#infra/index';

const ROOT = path.resolve(import.meta.dirname, '..');

function extractBexErrorCodeEnum(yamlText: string): string[] {
  const lines = yamlText.split('\n');
  const codes: string[] = [];
  let inBexSchema = false;
  let inEnum = false;

  for (const line of lines) {
    if (/^    BexErrorCode:\s*$/.test(line)) {
      inBexSchema = true;
      continue;
    }
    if (inBexSchema && /^    [A-Za-z0-9_-]+:\s*$/.test(line)) {
      break;
    }
    if (!inBexSchema) continue;
    if (/^      enum:\s*$/.test(line)) {
      inEnum = true;
      continue;
    }
    if (inEnum) {
      const match = line.match(/^        - ([A-Z0-9-]+)\s*$/);
      if (match?.[1]) {
        codes.push(match[1]);
      } else if (/^\s{0,6}\S/.test(line)) {
        break;
      }
    }
  }

  return codes;
}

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

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function readRouteKeys(template: Template): Set<string> {
  const keys = new Set<string>();
  for (const resource of Object.values(template.findResources('AWS::ApiGatewayV2::Route'))) {
    if (!isPlainRecord(resource)) continue;
    const props = resource['Properties'];
    if (!isPlainRecord(props)) continue;
    const routeKey = props['RouteKey'];
    if (typeof routeKey === 'string') keys.add(routeKey);
  }

  return keys;
}

describe('OpenAPI 3.1 Contract Parity (RFC-003 §2.6)', () => {
  it('should declare every synthesized AWS API Gateway HTTP API route in open-api.yaml or ott-open-api.yaml with zero drift', () => {
    const app = new cdk.App();
    const stack = new SecurityPlaneStack(app, 'OpenApiParityStack', {
      stage: 'dev',
      stackPrefix: DEPLOYMENT_DEFAULTS.stackPrefix,
      githubOrg: 'openclient',
      githubRepo: 'openclient-security-plane',
      githubOwnerId: '123456789',
      githubRepoId: '987654321',
      allowedBranch: 'main',
    });

    const template = Template.fromStack(stack);
    const cdkRouteKeys = readRouteKeys(template);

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
    assert.equal(documentedKeys.size, 69);
  });

  it('should declare exhaustive BexErrorCode enum parity in both open-api.yaml and ott-open-api.yaml', () => {
    const expected = [...BEX_ERROR_CODE_LIST].sort();
    for (const fileName of ['open-api.yaml', 'ott-open-api.yaml']) {
      const yamlText = fs.readFileSync(path.join(ROOT, fileName), 'utf8');
      const actual = extractBexErrorCodeEnum(yamlText).sort();
      assert.deepEqual(actual, expected, `${fileName} BexErrorCode enum drifted from Wave-0 BEX_ERROR_CODES`);
    }
  });
});
