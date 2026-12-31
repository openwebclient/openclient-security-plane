import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { DEPLOYMENT_DEFAULTS, SecurityPlaneStack } from '#infra/index';

interface CfnPolicyStatement {
  Action: string | string[];
  Resource: string | string[];
  Condition?: {
    'ForAllValues:StringLike'?: Record<string, string[]>;
    Null?: Record<string, string>;
  };
}

interface CfnIamPolicyResource {
  Type: 'AWS::IAM::Policy' | 'AWS::IAM::ManagedPolicy';
  Properties: {
    PolicyDocument: {
      Statement: CfnPolicyStatement[];
    };
  };
}

interface CfnIamRoleResource {
  Type: 'AWS::IAM::Role';
  Properties: {
    PermissionsBoundary?: unknown;
    AssumeRolePolicyDocument?: unknown;
  };
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isIamPolicyResource(val: unknown): val is CfnIamPolicyResource {
  if (!isPlainRecord(val)) return false;
  const type = val['Type'];
  if (type !== 'AWS::IAM::Policy' && type !== 'AWS::IAM::ManagedPolicy') return false;

  const props = val['Properties'];
  if (!isPlainRecord(props)) return false;
  const doc = props['PolicyDocument'];

  return isPlainRecord(doc) && Array.isArray(doc['Statement']);
}

function isInlineIamPolicyResource(val: unknown): val is CfnIamPolicyResource {
  return isIamPolicyResource(val) && val.Type === 'AWS::IAM::Policy';
}

function isIamRoleResource(val: unknown): val is CfnIamRoleResource {
  return isPlainRecord(val) && val['Type'] === 'AWS::IAM::Role' && isPlainRecord(val['Properties']);
}

function readResourcesMap(raw: unknown): Record<string, unknown> {
  if (!isPlainRecord(raw)) return {};
  const resources = raw['Resources'];

  return isPlainRecord(resources) ? resources : {};
}

describe('SecurityPlaneStack AWS CDK Least-Privilege IAM Assertions', () => {
  const app = new cdk.App();
  const stack = new SecurityPlaneStack(app, 'TestSecurityPlaneStack', {
    stage: 'prod',
    stackPrefix: DEPLOYMENT_DEFAULTS.stackPrefix,
    githubOrg: 'openclient-org',
    githubRepo: 'openclient-security-plane',
    githubOwnerId: '123456789',
    githubRepoId: '987654321',
    allowedBranch: 'main',
    corsAllowOrigins: DEPLOYMENT_DEFAULTS.corsAllowOrigins,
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
    const resources = readResourcesMap(raw);
    const policies = Object.entries(resources).filter(
      (entry): entry is [string, CfnIamPolicyResource] => isIamPolicyResource(entry[1]),
    );
    assert.ok(policies.length >= 5, 'Expected per-function policies plus permission boundary');

    for (const [logicalId, res] of policies) {
      const statements = res.Properties.PolicyDocument.Statement;
      for (const stmt of statements) {
        const actions = Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action];
        const stmtResources = Array.isArray(stmt.Resource) ? stmt.Resource : [stmt.Resource];

        for (const action of actions) {
          assert.notEqual(action, '*', `${logicalId} must never allow Action: "*"`);
          assert.ok(!String(action).endsWith(':*'), `${logicalId} must never allow wildcard service action "${action}"`);
        }

        for (const resource of stmtResources) {
          assert.notEqual(resource, '*', `${logicalId} must never allow Resource: "*"`);
        }
      }
    }
  });

  it('enforces per-function DynamoDB LeadingKeys isolation and split KMS key blast radius', () => {
    const resources = readResourcesMap(raw);
    const policies = Object.entries(resources).filter(
      (entry): entry is [string, CfnIamPolicyResource] => isInlineIamPolicyResource(entry[1]),
    );
    const findPolicy = (prefix: string): CfnIamPolicyResource | undefined =>
      policies.find(([id]) => id.startsWith(prefix))?.[1];

    const deviceAuthPolicy = findPolicy('DeviceAuthRole');
    const playbackLeasePolicy = findPolicy('PlaybackLeaseRole');
    const oauthVaultPolicy = findPolicy('OAuthVaultRole');
    const refreshWorkerPolicy = findPolicy('OAuthRefreshWorkerRole');
    const ottEdgePolicy = findPolicy('OttEdgeRole');
    const featureFlagsPolicy = findPolicy('FeatureFlagsRole');
    const profilePrefsPolicy = findPolicy('ProfilePrefsRole');

    assert.ok(deviceAuthPolicy && playbackLeasePolicy && oauthVaultPolicy && refreshWorkerPolicy && ottEdgePolicy && featureFlagsPolicy && profilePrefsPolicy);

    const hasLeadingKeys = (policy: CfnIamPolicyResource, expected: string[]): boolean =>
      policy.Properties.PolicyDocument.Statement.some(
        (s: CfnPolicyStatement) =>
          JSON.stringify(s.Condition?.['ForAllValues:StringLike']?.['dynamodb:LeadingKeys']) === JSON.stringify(expected) &&
          s.Condition?.Null?.['dynamodb:LeadingKeys'] === 'false',
      );

    assert.ok(hasLeadingKeys(deviceAuthPolicy, ['DEVICE#*', 'USERCODE#*', 'TOKEN#*', 'RATE_LIMIT#*', 'QR_NONCE#*', 'ACTIVATION_AUDIT#*']));
    assert.ok(hasLeadingKeys(playbackLeasePolicy, ['LEASE#*']));
    assert.ok(hasLeadingKeys(oauthVaultPolicy, ['VAULT#*']));
    assert.ok(hasLeadingKeys(refreshWorkerPolicy, ['VAULT#*']));
    assert.ok(hasLeadingKeys(ottEdgePolicy, ['OTT_CATALOG#*', 'OTT_USER#*']));
    assert.ok(hasLeadingKeys(featureFlagsPolicy, ['FEATURE_FLAG#*', 'REMOTE_CONFIG#*', 'FEATURE_AUDIT#*']));
    assert.ok(hasLeadingKeys(profilePrefsPolicy, ['PROFILE#*', 'PREFS#*']));

    assert.ok(!JSON.stringify(playbackLeasePolicy).includes('kms:Decrypt'));
    assert.ok(!JSON.stringify(ottEdgePolicy).includes('kms:Decrypt'));
    assert.ok(!JSON.stringify(featureFlagsPolicy).includes('kms:Decrypt'));
    assert.ok(!JSON.stringify(profilePrefsPolicy).includes('kms:Decrypt'));
    assert.ok(!JSON.stringify(profilePrefsPolicy).includes('VAULT#*'));
    assert.ok(!JSON.stringify(featureFlagsPolicy).includes('VAULT#*'));
    assert.ok(!JSON.stringify(ottEdgePolicy).includes('VAULT#*'));
    assert.ok(!JSON.stringify(oauthVaultPolicy).includes('kms:Decrypt'));
    assert.ok(!JSON.stringify(oauthVaultPolicy).includes('kms:Sign'));
    assert.ok(!JSON.stringify(refreshWorkerPolicy).includes('kms:Sign'));
  });

  it('locks GitHub Actions OIDC deploy role to repo/branch and attaches an IAM Permission Boundary', () => {
    const resources = readResourcesMap(raw);
    const oidcRoles = Object.entries(resources).filter(
      (entry): entry is [string, CfnIamRoleResource] =>
        isIamRoleResource(entry[1]) && entry[0].startsWith('GitHubOidcDeployRole'),
    );
    assert.equal(oidcRoles.length, 1);

    const firstOidcRole = oidcRoles[0];
    assert.ok(firstOidcRole);
    const roleProps = firstOidcRole[1].Properties;
    assert.ok(roleProps.PermissionsBoundary, 'GitHub OIDC deploy role MUST attach a PermissionsBoundary');

    const trustJson = JSON.stringify(roleProps.AssumeRolePolicyDocument);
    assert.ok(trustJson.includes('sts.amazonaws.com'));
    assert.ok(
      trustJson.includes('repo:openclient-org@123456789/openclient-security-plane@987654321:ref:refs/heads/main'),
      'Expected immutable GitHub OIDC subject claim with owner and repository IDs',
    );
    assert.ok(
      !trustJson.includes('repo:openclient-org/openclient-security-plane:ref:refs/heads/main'),
      'Must not trust the legacy non-immutable GitHub OIDC subject claim',
    );
  });

  it('rejects non-numeric GitHub owner or repository IDs when building immutable OIDC subject claims', () => {
    const invalidApp = new cdk.App();
    assert.throws(
      () =>
        new SecurityPlaneStack(invalidApp, 'InvalidOidcSubjectStack', {
          stage: 'dev',
          stackPrefix: DEPLOYMENT_DEFAULTS.stackPrefix,
          githubOrg: 'openclient-org',
          githubRepo: 'openclient-security-plane',
          githubOwnerId: 'not-numeric',
          githubRepoId: '987654321',
          env: { account: '111122223333', region: 'us-east-1' },
        }),
      /numeric/i,
    );
  });

  it('wires API Gateway HTTP API routes, SNS refresh subscription, real ARM64 Lambda entrypoints, and API domain outputs', () => {
    template.resourceCountIs('AWS::ApiGatewayV2::Api', 1);
    template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
      CorsConfiguration: {
        AllowOrigins: [...DEPLOYMENT_DEFAULTS.corsAllowOrigins],
      },
    });
    template.resourceCountIs('AWS::ApiGatewayV2::Route', 67);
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
    template.hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs24.x',
      Architectures: ['arm64'],
      Handler: 'src/aws/lambdaEntrypoints.featureFlagsHandler',
    });
    template.hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs24.x',
      Architectures: ['arm64'],
      Handler: 'src/aws/lambdaEntrypoints.profilePrefsHandler',
    });
    template.hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs24.x',
      Architectures: ['arm64'],
      Handler: 'src/aws/lambdaEntrypoints.ingestIntakeHandler',
    });

    const outputs = template.findOutputs('*');
    assert.ok(outputs['SecurityPlaneApiUrl'], 'Expected SecurityPlaneApiUrl CloudFormation output');
    assert.ok(outputs['SecurityPlaneApiDomain'], 'Expected SecurityPlaneApiDomain CloudFormation output');
    assert.ok(outputs['GitHubOidcDeployRoleArn'], 'Expected GitHubOidcDeployRoleArn CloudFormation output');
  });

  it('defaults DynamoDB PITR off in dev stage for zero-cost free-tier operation', () => {
    const devApp = new cdk.App();
    const devStack = new SecurityPlaneStack(devApp, 'DevSecurityPlaneStack', {
      stage: 'dev',
      stackPrefix: DEPLOYMENT_DEFAULTS.stackPrefix,
      githubOrg: 'openclient-org',
      githubRepo: 'openclient-security-plane',
      githubOwnerId: '123456789',
      githubRepoId: '987654321',
      env: { account: '111122223333', region: 'us-east-1' },
    });
    const devTemplate = Template.fromStack(devStack);

    devTemplate.hasResourceProperties('AWS::DynamoDB::Table', {
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: false },
    });
    devTemplate.resourceCountIs('AWS::Logs::LogGroup', 9);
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
