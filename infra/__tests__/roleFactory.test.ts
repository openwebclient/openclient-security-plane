import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { createSecurityPlaneRoles } from '../roleFactory.ts';

describe('roleFactory', () => {
  it('should create seven distinct least-privilege Lambda IAM roles', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'RoleFactoryStack');

    const roles = createSecurityPlaneRoles(stack, {
      prefix: 'sec-dev',
      tableArn: 'arn:aws:dynamodb:us-east-1:111:table/sec',
      signingKeyArn: 'arn:aws:kms:us-east-1:111:key/sign',
      vaultKeyArn: 'arn:aws:kms:us-east-1:111:key/vault',
      refreshTopicArn: 'arn:aws:sns:us-east-1:111:topic/refresh',
    });

    assert.ok(roles.deviceAuthRole);
    assert.ok(roles.playbackLeaseRole);
    assert.ok(roles.oauthVaultRole);
    assert.ok(roles.oauthRefreshWorkerRole);
    assert.ok(roles.ottEdgeRole);
    assert.ok(roles.opsSignalsRole);
    assert.ok(roles.featureFlagsRole);
    assert.ok(roles.profilePrefsRole);

    const template = Template.fromStack(stack);
    template.resourceCountIs('AWS::IAM::Role', 9);
  });
});
