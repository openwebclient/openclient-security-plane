import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as iam from 'aws-cdk-lib/aws-iam';
import { buildSharedLambdaEnv, registerSecurityPlaneOutputs } from '../stackBindings.ts';

describe('stackBindings', () => {
  it('should build shared Lambda env and register API + OIDC CloudFormation outputs', () => {
    const env = buildSharedLambdaEnv({
      stage: 'dev',
      tableName: 'tbl',
      signingKeyArn: 'arn:sign',
      vaultKeyArn: 'arn:vault',
      corsAllowOrigins: ['https://example.com'],
    });
    assert.equal(env['STAGE'], 'dev');
    assert.equal(env['CORS_ALLOW_ORIGINS'], 'https://example.com');

    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'OutputsStack');
    const api = new apigwv2.HttpApi(stack, 'Api');
    const role = new iam.Role(stack, 'Role', { assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com') });
    registerSecurityPlaneOutputs(stack, api, role);

    const outputs = Template.fromStack(stack).findOutputs('*');
    assert.ok(outputs['SecurityPlaneApiUrl']);
    assert.ok(outputs['SecurityPlaneApiDomain']);
    assert.ok(outputs['GitHubOidcDeployRoleArn']);
  });
});
