import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { DEPLOYMENT_DEFAULTS } from '../deploymentDefaults.ts';
import { SecurityPlaneStack } from '../securityPlaneStack.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('SecurityPlaneStack', () => {
  it('should throw TypeError when stackPrefix is blank', () => {
    const app = new cdk.App();
    assert.throws(
      () =>
        new SecurityPlaneStack(app, 'BadStack', {
          stage: 'dev',
          stackPrefix: '   ',
          githubOrg: 'org',
          githubRepo: 'repo',
          githubOwnerId: '123',
          githubRepoId: '456',
        }),
      TypeError,
    );
  });

  it('should synthesize DynamoDB, KMS, SNS, HTTP API, Lambdas, and OIDC role cleanly', () => {
    const app = new cdk.App();
    const stack = new SecurityPlaneStack(app, 'UnitSecurityPlaneStack', {
      stage: 'dev',
      stackPrefix: DEPLOYMENT_DEFAULTS.stackPrefix,
      githubOrg: 'openclient',
      githubRepo: 'openclient-security-plane',
      githubOwnerId: '123456789',
      githubRepoId: '987654321',
      corsAllowOrigins: DEPLOYMENT_DEFAULTS.corsAllowOrigins,
      lambdaCodeAssetPath: path.join(ROOT_DIR, 'src'),
    });

    const template = Template.fromStack(stack);
    template.resourceCountIs('AWS::DynamoDB::Table', 1);
    template.resourceCountIs('AWS::KMS::Key', 2);
    template.resourceCountIs('AWS::ApiGatewayV2::Api', 1);
  });
});
