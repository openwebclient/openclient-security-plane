import { describe, it } from 'node:test';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import {
  buildDynamoPartitionPolicy,
  buildKmsScopedPolicy,
  createScopedLambdaRole,
} from '../iamPolicies.ts';

describe('iamPolicies', () => {
  it('should build LeadingKeys-locked DynamoDB statements, KMS policies, and scoped Lambda log roles', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'IamPoliciesStack');

    const ddb = buildDynamoPartitionPolicy('arn:aws:dynamodb:us-east-1:111122223333:table/t', ['dynamodb:GetItem'], ['DEVICE#*']);
    const kms = buildKmsScopedPolicy('arn:aws:kms:us-east-1:111122223333:key/k', ['kms:Sign']);

    createScopedLambdaRole(stack, 'ScopedRole', {
      functionName: 'fn-test',
      description: 'Test scoped role',
      statements: [ddb, kms],
    });

    const template = Template.fromStack(stack);
    template.resourceCountIs('AWS::IAM::Role', 1);
    template.resourceCountIs('AWS::IAM::Policy', 1);
  });
});
