import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import type * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as sns from 'aws-cdk-lib/aws-sns';
import type { Construct } from 'constructs';
import { createGitHubOidcDeployRole } from './oidcDeployRole.ts';
import { createSecurityPlaneRoles } from './roleFactory.ts';

/**
 * Deployment parameters for synthesizing the zero-trust Security Plane AWS CDK stack.
 */
export interface SecurityPlaneStackProps extends cdk.StackProps {
  stage: string;
  githubOrg: string;
  githubRepo: string;
  allowedBranch?: string;
}

const PLACEHOLDER_HANDLER = 'exports.handler = async () => ({ statusCode: 200, body: "ok" });';

/**
 * AWS CDK stack enforcing per-function least-privilege IAM roles, DynamoDB `LeadingKeys`
 * partition isolation, split KMS signing vs. vault keys, and GitHub OIDC deploy boundaries.
 */
export class SecurityPlaneStack extends cdk.Stack {
  readonly table: dynamodb.Table;
  readonly signingKey: kms.Key;
  readonly vaultEncryptionKey: kms.Key;
  readonly refreshTopic: sns.Topic;

  constructor(scope: Construct, id: string, props: SecurityPlaneStackProps) {
    super(scope, id, props);

    const prefix = `openclient-security-plane-${props.stage}`;

    this.table = new dynamodb.Table(this, 'SecurityPlaneTable', {
      tableName: prefix,
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      stream: dynamodb.StreamViewType.NEW_AND_OLD_IMAGES,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    this.signingKey = new kms.Key(this, 'JwtAndEdgeSigningKey', {
      description: 'Asymmetric P-256 KMS key for JWT and CloudFront edge signing (private key never leaves KMS).',
      keySpec: kms.KeySpec.ECC_NIST_P256,
      keyUsage: kms.KeyUsage.SIGN_VERIFY,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    this.vaultEncryptionKey = new kms.Key(this, 'OAuthVaultEncryptionKey', {
      description: 'Symmetric KMS key isolated strictly for third-party OAuth vault envelope encryption.',
      keySpec: kms.KeySpec.SYMMETRIC_DEFAULT,
      keyUsage: kms.KeyUsage.ENCRYPT_DECRYPT,
      enableKeyRotation: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    this.refreshTopic = new sns.Topic(this, 'OAuthRefreshTopic', {
      topicName: `${prefix}-oauth-refresh`,
      masterKey: this.vaultEncryptionKey,
    });

    const roles = createSecurityPlaneRoles(this, {
      prefix,
      tableArn: this.table.tableArn,
      signingKeyArn: this.signingKey.keyArn,
      vaultKeyArn: this.vaultEncryptionKey.keyArn,
      refreshTopicArn: this.refreshTopic.topicArn,
    });

    const fnSpecs: ReadonlyArray<{ id: string; name: string; role: iam.Role }> = [
      { id: 'DeviceAuthFn', name: `${prefix}-device-auth`, role: roles.deviceAuthRole },
      { id: 'PlaybackLeaseFn', name: `${prefix}-playback-lease`, role: roles.playbackLeaseRole },
      { id: 'OAuthVaultApiFn', name: `${prefix}-oauth-vault`, role: roles.oauthVaultRole },
      { id: 'OAuthRefreshWorkerFn', name: `${prefix}-oauth-refresh-worker`, role: roles.oauthRefreshWorkerRole },
    ];

    for (const spec of fnSpecs) {
      new lambda.Function(this, spec.id, {
        functionName: spec.name,
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: 'index.handler',
        code: lambda.Code.fromInline(PLACEHOLDER_HANDLER),
        role: spec.role,
        environment: { TABLE_NAME: this.table.tableName, STAGE: props.stage },
      });
    }

    createGitHubOidcDeployRole(this, 'GitHubOidcDeployRole', {
      githubOrg: props.githubOrg,
      githubRepo: props.githubRepo,
      allowedBranch: props.allowedBranch,
      stackPrefix: prefix,
    });
  }
}
