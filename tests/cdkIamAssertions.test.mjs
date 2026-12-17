import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { SecurityPlaneStack } from '../dist/infra/index.js';

describe('SecurityPlaneStack AWS CDK Least-Privilege IAM Assertions', () => {
  const app = new cdk.App();
  const stack = new SecurityPlaneStack(app, 'TestSecurityPlaneStack', {
    stage: 'prod',
    githubOrg: 'openclient-org',
    githubRepo: 'openclient-security-plane',
    allowedBranch: 'main',
    env: { account: '111122223333', region: 'us-east-1' },
  });
  const template = Template.fromStack(stack);
  const raw = template.toJSON();

  it('provisions DynamoDB single-table with TTL, streams, PITR, and split asymmetric/symmetric KMS keys', () => {
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      BillingMode: 'PAY_PER_REQUEST',
      TimeToLiveSpecification: { AttributeName: 'ttl', Enabled: true },
      StreamSpecification: { StreamViewType: 'NEW_AND_OLD_IMAGES' },
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
    });

    template.hasResourceProperties('AWS::KMS::Key', {
      KeySpec: 'ECC_NIST_P256',
      KeyUsage: 'SIGN_VERIFY',
    });

    template.hasResourceProperties('AWS::KMS::Key', {
      KeySpec: 'SYMMETRIC_DEFAULT',
      KeyUsage: 'ENCRYPT_DECRYPT',
      EnableKeyRotation: true,
    });
  });

  it('enforces zero wildcard actions or wildcard resources across every synthesized IAM policy', () => {
    const policies = Object.entries(raw.Resources).filter(
      ([, res]) => res.Type === 'AWS::IAM::Policy' || res.Type === 'AWS::IAM::ManagedPolicy',
    );
    assert.ok(policies.length >= 5, 'Expected per-function policies plus permission boundary');

    for (const [logicalId, res] of policies) {
      const statements = res.Properties.PolicyDocument.Statement;
      for (const stmt of statements) {
        const actions = Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action];
        const resources = Array.isArray(stmt.Resource) ? stmt.Resource : [stmt.Resource];

        for (const action of actions) {
          assert.notEqual(action, '*', `${logicalId} must never allow Action: "*"`);
          assert.ok(!String(action).endsWith(':*'), `${logicalId} must never allow wildcard service action "${action}"`);
        }

        for (const resource of resources) {
          assert.notEqual(resource, '*', `${logicalId} must never allow Resource: "*"`);
        }
      }
    }
  });

  it('enforces per-function DynamoDB LeadingKeys isolation and split KMS key blast radius', () => {
    const policies = Object.entries(raw.Resources).filter(([, res]) => res.Type === 'AWS::IAM::Policy');
    const findPolicy = (prefix) => policies.find(([id]) => id.startsWith(prefix))?.[1];

    const deviceAuthPolicy = findPolicy('DeviceAuthRole');
    const playbackLeasePolicy = findPolicy('PlaybackLeaseRole');
    const oauthVaultPolicy = findPolicy('OAuthVaultRole');
    const refreshWorkerPolicy = findPolicy('OAuthRefreshWorkerRole');
    const ottEdgePolicy = findPolicy('OttEdgeRole');

    assert.ok(deviceAuthPolicy && playbackLeasePolicy && oauthVaultPolicy && refreshWorkerPolicy && ottEdgePolicy);

    const hasLeadingKeys = (policy, expected) =>
      policy.Properties.PolicyDocument.Statement.some(
        (s) =>
          JSON.stringify(s.Condition?.['ForAllValues:StringLike']?.['dynamodb:LeadingKeys']) === JSON.stringify(expected) &&
          s.Condition?.Null?.['dynamodb:LeadingKeys'] === 'false',
      );

    assert.ok(hasLeadingKeys(deviceAuthPolicy, ['DEVICE#*', 'USERCODE#*', 'TOKEN#*']));
    assert.ok(hasLeadingKeys(playbackLeasePolicy, ['LEASE#*']));
    assert.ok(hasLeadingKeys(oauthVaultPolicy, ['VAULT#*']));
    assert.ok(hasLeadingKeys(refreshWorkerPolicy, ['VAULT#*']));
    assert.ok(hasLeadingKeys(ottEdgePolicy, ['OTT_CATALOG#*', 'OTT_USER#*']));

    // PlaybackLeaseRole & OttEdgeRole must never hold kms:Decrypt; OAuthRefreshWorkerRole must never hold kms:Sign
    assert.ok(!JSON.stringify(playbackLeasePolicy).includes('kms:Decrypt'));
    assert.ok(!JSON.stringify(ottEdgePolicy).includes('kms:Decrypt'));
    assert.ok(!JSON.stringify(ottEdgePolicy).includes('VAULT#*'));
    assert.ok(!JSON.stringify(oauthVaultPolicy).includes('kms:Decrypt'));
    assert.ok(!JSON.stringify(oauthVaultPolicy).includes('kms:Sign'));
    assert.ok(!JSON.stringify(refreshWorkerPolicy).includes('kms:Sign'));
  });

  it('locks GitHub Actions OIDC deploy role to repo/branch and attaches an IAM Permission Boundary', () => {
    const oidcRoles = Object.entries(raw.Resources).filter(
      ([id, res]) => res.Type === 'AWS::IAM::Role' && id.startsWith('GitHubOidcDeployRole'),
    );
    assert.equal(oidcRoles.length, 1);

    const roleProps = oidcRoles[0][1].Properties;
    assert.ok(roleProps.PermissionsBoundary, 'GitHub OIDC deploy role MUST attach a PermissionsBoundary');

    const trustJson = JSON.stringify(roleProps.AssumeRolePolicyDocument);
    assert.ok(trustJson.includes('sts.amazonaws.com'));
    assert.ok(trustJson.includes('repo:openclient-org/openclient-security-plane:ref:refs/heads/main'));
  });

  it('wires API Gateway HTTP API routes, SNS refresh subscription, real ARM64 Lambda entrypoints, and API domain outputs', () => {
    template.resourceCountIs('AWS::ApiGatewayV2::Api', 1);
    template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
      CorsConfiguration: {
        AllowOrigins: ['https://openwebclient.github.io', 'https://bbcawodu.github.io', 'http://127.0.0.1:4173', 'http://localhost:4173', 'http://localhost:5173'],
      },
    });
    template.resourceCountIs('AWS::ApiGatewayV2::Route', 43);
    template.resourceCountIs('AWS::SNS::Subscription', 1);

    template.hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs24.x',
      Architectures: ['arm64'],
      Handler: 'src/aws/lambdaEntrypoints.deviceAuthHandler',
    });
    template.hasResourceProperties('AWS::Lambda::Function', {
      Handler: 'src/aws/lambdaEntrypoints.playbackLeaseHandler',
    });
    template.hasResourceProperties('AWS::Lambda::Function', {
      Handler: 'src/aws/lambdaEntrypoints.oauthVaultHandler',
    });
    template.hasResourceProperties('AWS::Lambda::Function', {
      Handler: 'src/aws/lambdaEntrypoints.oauthRefreshWorkerHandler',
    });
    template.hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs24.x',
      Architectures: ['arm64'],
      Handler: 'src/aws/lambdaEntrypoints.ottEdgeHandler',
    });
    template.hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs24.x',
      Architectures: ['arm64'],
      MemorySize: 128,
      Handler: 'src/aws/lambdaEntrypoints.opsSignalsHandler',
    });

    const outputs = template.findOutputs('*');
    assert.ok(outputs.SecurityPlaneApiUrl, 'Expected SecurityPlaneApiUrl CloudFormation output');
    assert.ok(outputs.SecurityPlaneApiDomain, 'Expected SecurityPlaneApiDomain CloudFormation output');
  });

  it('defaults DynamoDB PITR off in dev stage for zero-cost free-tier operation', () => {
    const devApp = new cdk.App();
    const devStack = new SecurityPlaneStack(devApp, 'DevSecurityPlaneStack', {
      stage: 'dev',
      githubOrg: 'openclient-org',
      githubRepo: 'openclient-security-plane',
      env: { account: '111122223333', region: 'us-east-1' },
    });
    const devTemplate = Template.fromStack(devStack);

    devTemplate.hasResourceProperties('AWS::DynamoDB::Table', {
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: false },
    });
    devTemplate.resourceCountIs('AWS::Logs::LogGroup', 6);
    devTemplate.hasResourceProperties('AWS::Logs::LogGroup', {
      RetentionInDays: 7,
    });
    devTemplate.hasResourceProperties('AWS::KMS::Key', {
      PendingWindowInDays: 7,
    });
  });

  it('enforces RFC-003 v1.1 denial-of-wallet bounds: Lambda caps, API throttling, SQS DLQ, and zero idle NAT Gateways', () => {
    template.resourceCountIs('AWS::EC2::NatGateway', 0);
    template.resourceCountIs('AWS::SQS::Queue', 1);

    template.hasResourceProperties('AWS::Lambda::Function', {
      MemorySize: 256,
      Timeout: 15,
      ReservedConcurrentExecutions: 25,
    });

    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      DefaultRouteSettings: {
        ThrottlingRateLimit: 100,
        ThrottlingBurstLimit: 200,
      },
    });
  });
});
