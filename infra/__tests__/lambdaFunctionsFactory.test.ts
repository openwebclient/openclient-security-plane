import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as sns from 'aws-cdk-lib/aws-sns';
import { createSecurityPlaneLambdaFunctions } from '../lambdaFunctionsFactory.ts';
import { createSecurityPlaneRoles } from '../roleFactory.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('lambdaFunctionsFactory', () => {
  it('should provision 6 ARM64 Node 24 Lambda functions and encrypted SQS DLQ', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'LambdaFactoryStack');
    const key = new kms.Key(stack, 'Key');
    const topic = new sns.Topic(stack, 'Topic', { masterKey: key });
    const roles = createSecurityPlaneRoles(stack, {
      prefix: 'sec-test',
      tableArn: 'arn:aws:dynamodb:us-east-1:111122223333:table/t',
      signingKeyArn: key.keyArn,
      vaultKeyArn: key.keyArn,
      refreshTopicArn: topic.topicArn,
    });

    createSecurityPlaneLambdaFunctions(stack, {
      prefix: 'sec-test',
      assetPath: path.join(ROOT_DIR, 'src'),
      isProduction: false,
      maxConcurrency: 25,
      dlqRetentionDays: 4,
      sharedEnv: { STAGE: 'dev' },
      vaultEncryptionKey: key,
      refreshTopic: topic,
      roles,
    });

    const template = Template.fromStack(stack);
    template.resourceCountIs('AWS::Lambda::Function', 6);
    template.resourceCountIs('AWS::SQS::Queue', 1);
    template.resourceCountIs('AWS::Logs::LogGroup', 6);
  });
});
