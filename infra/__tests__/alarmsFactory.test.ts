import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { DEPLOYMENT_DEFAULTS, SecurityPlaneStack } from '#infra/index';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('alarmsFactory', () => {
  it('synthesizes 6 CloudWatch alarms-as-code for API 5xx, Lambda errors, DLQ depth, and DynamoDB system errors', () => {
    const app = new cdk.App();
    const stack = new SecurityPlaneStack(app, 'AlarmsFactoryTestStack', {
      stage: 'prod',
      stackPrefix: DEPLOYMENT_DEFAULTS.stackPrefix,
      githubOrg: 'openwebclient',
      githubRepo: 'openclient-security-plane',
      githubOwnerId: '123456789',
      githubRepoId: '987654321',
      lambdaCodeAssetPath: path.join(ROOT_DIR, 'src'),
    });

    const template = Template.fromStack(stack);
    const alarms = template.findResources('AWS::CloudWatch::Alarm');

    assert.equal(Object.keys(alarms).length, 6);
    template.hasResourceProperties('AWS::CloudWatch::Alarm', {
      AlarmName: 'openclient-security-plane-prod-http-api-5xx',
      Threshold: 5,
    });
    template.hasResourceProperties('AWS::CloudWatch::Alarm', {
      AlarmName: 'openclient-security-plane-prod-oauth-refresh-dlq-depth',
      Threshold: 1,
    });
    template.hasResourceProperties('AWS::CloudWatch::Alarm', {
      AlarmName: 'openclient-security-plane-prod-dynamodb-system-errors',
      Threshold: 1,
    });
  });
});
