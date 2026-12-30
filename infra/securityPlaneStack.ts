import * as cdk from 'aws-cdk-lib';
import type * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as sns from 'aws-cdk-lib/aws-sns';
import type { Construct } from 'constructs';
import { resolveCloudSecurityDefaults } from '#src/ports/index';
import { createSecurityPlaneAlarms, type SecurityPlaneAlarms } from './alarmsFactory.ts';
import { createSecurityPlaneHttpApi } from './httpApiFactory.ts';
import { createSecurityPlaneLambdaFunctions } from './lambdaFunctionsFactory.ts';
import { createGitHubOidcDeployRole } from './oidcDeployRole.ts';
import { createSecurityPlaneRoles } from './roleFactory.ts';
import {
  buildLambdaEnvFromStackProps,
  registerSecurityPlaneOutputs,
  resolveDefaultLambdaAssetPath,
} from './stackBindings.ts';

/**
 * Deployment parameters for synthesizing the zero-trust Security Plane AWS CDK stack.
 */
export interface SecurityPlaneStackProps extends cdk.StackProps {
  stage: string;
  stackPrefix: string;
  githubOrg: string;
  githubRepo: string;
  githubOwnerId: string;
  githubRepoId: string;
  allowedBranch?: string;
  corsAllowOrigins?: ReadonlyArray<string>;
  issuer?: string;
  audience?: string;
  verificationUri?: string;
  cloudfrontDomain?: string;
  cloudfrontKeyPairId?: string;
  enablePointInTimeRecovery?: boolean;
  lambdaCodeAssetPath?: string;
  /** Hard per-Lambda concurrency cap preventing denial-of-wallet spikes (RFC-003 v1.1 §2.3). */
  maxFunctionConcurrency?: number;
}

/**
 * AWS CDK stack enforcing per-function least-privilege IAM roles, DynamoDB `LeadingKeys`
 * partition isolation, split KMS signing vs. vault keys, HTTP API routing, and OIDC boundaries.
 */
export class SecurityPlaneStack extends cdk.Stack {
  readonly table: dynamodb.Table;
  readonly signingKey: kms.Key;
  readonly vaultEncryptionKey: kms.Key;
  readonly refreshTopic: sns.Topic;
  readonly httpApi: apigwv2.HttpApi;
  readonly alarms: SecurityPlaneAlarms;

  constructor(scope: Construct, id: string, props: SecurityPlaneStackProps) {
    super(scope, id, props);

    const basePrefix = props.stackPrefix.trim();
    if (!basePrefix) throw new TypeError('SecurityPlaneStack: stackPrefix is required.');

    const prefix = `${basePrefix}-${props.stage}`;
    const cloudPolicy = resolveCloudSecurityDefaults({
      stage: props.stage,
      provider: 'aws',
      ...(props.maxFunctionConcurrency !== undefined ? { maxConcurrency: props.maxFunctionConcurrency } : {}),
    });
    const keyPendingWindow = cdk.Duration.days(cloudPolicy.keyDeletionWindowDays);

    this.table = new dynamodb.Table(this, 'SecurityPlaneTable', {
      tableName: prefix,
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      stream: dynamodb.StreamViewType.NEW_AND_OLD_IMAGES,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: props.enablePointInTimeRecovery ?? cloudPolicy.isProduction },
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    this.signingKey = new kms.Key(this, 'JwtAndEdgeSigningKey', {
      description: 'Asymmetric P-256 KMS key for JWT and CloudFront edge signing (private key never leaves KMS).',
      keySpec: kms.KeySpec.ECC_NIST_P256,
      keyUsage: kms.KeyUsage.SIGN_VERIFY,
      pendingWindow: keyPendingWindow,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    this.vaultEncryptionKey = new kms.Key(this, 'OAuthVaultEncryptionKey', {
      description: 'Symmetric KMS key isolated strictly for third-party OAuth vault envelope encryption.',
      keySpec: kms.KeySpec.SYMMETRIC_DEFAULT,
      keyUsage: kms.KeyUsage.ENCRYPT_DECRYPT,
      enableKeyRotation: true,
      pendingWindow: keyPendingWindow,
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

    const sharedEnv = buildLambdaEnvFromStackProps(
      props.stage,
      this.table.tableName,
      this.signingKey.keyArn,
      this.vaultEncryptionKey.keyArn,
      props,
    );

    const fns = createSecurityPlaneLambdaFunctions(this, {
      prefix,
      assetPath: props.lambdaCodeAssetPath ?? resolveDefaultLambdaAssetPath(import.meta.url),
      isProduction: cloudPolicy.isProduction,
      maxConcurrency: cloudPolicy.maxConcurrency,
      dlqRetentionDays: cloudPolicy.dlqRetentionDays,
      sharedEnv,
      vaultEncryptionKey: this.vaultEncryptionKey,
      refreshTopic: this.refreshTopic,
      roles,
    });

    this.httpApi = createSecurityPlaneHttpApi(this, {
      apiName: `${prefix}-http-api`,
      deviceAuthFn: fns.deviceAuthFn,
      playbackLeaseFn: fns.playbackLeaseFn,
      oauthVaultFn: fns.oauthVaultFn,
      ottEdgeFn: fns.ottEdgeFn,
      opsSignalsFn: fns.opsSignalsFn,
      ...(props.corsAllowOrigins ? { corsAllowOrigins: props.corsAllowOrigins } : {}),
    });

    this.alarms = createSecurityPlaneAlarms(this, {
      prefix,
      httpApi: this.httpApi,
      table: this.table,
      deviceAuthFn: fns.deviceAuthFn,
      playbackLeaseFn: fns.playbackLeaseFn,
      oauthVaultFn: fns.oauthVaultFn,
      refreshDlq: fns.refreshDlq,
    });

    const oidc = createGitHubOidcDeployRole(this, 'GitHubOidcDeployRole', {
      githubOrg: props.githubOrg,
      githubRepo: props.githubRepo,
      githubOwnerId: props.githubOwnerId,
      githubRepoId: props.githubRepoId,
      stackPrefix: prefix,
      ...(props.allowedBranch !== undefined ? { allowedBranch: props.allowedBranch } : {}),
    });

    registerSecurityPlaneOutputs(this, this.httpApi, oidc.deployRole);
  }
}
