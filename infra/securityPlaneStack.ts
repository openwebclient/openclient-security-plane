import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cdk from 'aws-cdk-lib';
import type * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import type * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { SnsEventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import type { Construct } from 'constructs';
import { resolveCloudSecurityDefaults } from '../src/ports/index.ts';
import { createSecurityPlaneHttpApi } from './httpApiFactory.ts';
import { createGitHubOidcDeployRole } from './oidcDeployRole.ts';
import { createSecurityPlaneRoles } from './roleFactory.ts';

/**
 * Deployment parameters for synthesizing the zero-trust Security Plane AWS CDK stack.
 */
export interface SecurityPlaneStackProps extends cdk.StackProps {
  stage: string;
  githubOrg: string;
  githubRepo: string;
  githubOwnerId: string;
  githubRepoId: string;
  allowedBranch?: string;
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

function resolveDefaultLambdaAssetPath(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const distRoot = path.resolve(currentDir, '..');
  if (fs.existsSync(path.join(distRoot, 'src', 'aws', 'lambdaEntrypoints.js'))) {
    return distRoot;
  }

  return path.resolve(distRoot, 'dist');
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

  constructor(scope: Construct, id: string, props: SecurityPlaneStackProps) {
    super(scope, id, props);

    const prefix = `openclient-security-plane-${props.stage}`;
    const cloudPolicy = resolveCloudSecurityDefaults({
      stage: props.stage,
      provider: 'aws',
      maxConcurrency: props.maxFunctionConcurrency,
    });
    const isProd = cloudPolicy.isProduction;
    const pitrEnabled = props.enablePointInTimeRecovery ?? isProd;
    const keyPendingWindow = cdk.Duration.days(cloudPolicy.keyDeletionWindowDays);
    const logRetention = isProd ? logs.RetentionDays.ONE_MONTH : logs.RetentionDays.ONE_WEEK;

    this.table = new dynamodb.Table(this, 'SecurityPlaneTable', {
      tableName: prefix,
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      stream: dynamodb.StreamViewType.NEW_AND_OLD_IMAGES,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: pitrEnabled },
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

    const assetPath = props.lambdaCodeAssetPath ?? resolveDefaultLambdaAssetPath();
    const sharedEnv: Record<string, string> = {
      STAGE: props.stage,
      TABLE_NAME: this.table.tableName,
      SIGNING_KEY_ID: this.signingKey.keyArn,
      VAULT_KEY_ID: this.vaultEncryptionKey.keyArn,
      ISSUER: props.issuer ?? `https://auth.${props.stage}.openclient.local`,
      AUDIENCE: props.audience ?? 'openclient-media',
      VERIFICATION_URI: props.verificationUri ?? `https://app.${props.stage}.openclient.local/activate`,
      CLOUDFRONT_DOMAIN: props.cloudfrontDomain ?? `media.${props.stage}.openclient.local`,
      CLOUDFRONT_KEY_PAIR_ID: props.cloudfrontKeyPairId ?? 'KOPENCLIENTDEV',
    };

    const makeFn = (fnId: string, name: string, handler: string, role: iam.Role, memorySize = 256): lambda.Function => {
      const logGroup = new logs.LogGroup(this, `${fnId}Logs`, {
        logGroupName: `/aws/lambda/${name}`,
        retention: logRetention,
        removalPolicy: isProd ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
      });

      return new lambda.Function(this, fnId, {
        functionName: name,
        runtime: lambda.Runtime.NODEJS_24_X,
        architecture: lambda.Architecture.ARM_64,
        memorySize,
        timeout: cdk.Duration.seconds(15),
        reservedConcurrentExecutions: cloudPolicy.maxConcurrency,
        handler,
        code: lambda.Code.fromAsset(assetPath),
        role,
        logGroup,
        environment: sharedEnv,
      });
    };

    const deviceAuthFn = makeFn('DeviceAuthFn', `${prefix}-device-auth`, 'src/aws/lambdaEntrypoints.deviceAuthHandler', roles.deviceAuthRole);
    const playbackLeaseFn = makeFn('PlaybackLeaseFn', `${prefix}-playback-lease`, 'src/aws/lambdaEntrypoints.playbackLeaseHandler', roles.playbackLeaseRole);
    const oauthVaultFn = makeFn('OAuthVaultApiFn', `${prefix}-oauth-vault`, 'src/aws/lambdaEntrypoints.oauthVaultHandler', roles.oauthVaultRole);
    const refreshWorkerFn = makeFn('OAuthRefreshWorkerFn', `${prefix}-oauth-refresh-worker`, 'src/aws/lambdaEntrypoints.oauthRefreshWorkerHandler', roles.oauthRefreshWorkerRole);
    const ottEdgeFn = makeFn('OttEdgeApiFn', `${prefix}-ott-edge`, 'src/aws/lambdaEntrypoints.ottEdgeHandler', roles.ottEdgeRole);
    const opsSignalsFn = makeFn('OpsSignalsFn', `${prefix}-ops-signals`, 'src/aws/lambdaEntrypoints.opsSignalsHandler', roles.opsSignalsRole, 128);

    const refreshDlq = new sqs.Queue(this, 'OAuthRefreshDlq', {
      queueName: `${prefix}-oauth-refresh-dlq`,
      retentionPeriod: cdk.Duration.days(cloudPolicy.dlqRetentionDays),
      encryptionMasterKey: this.vaultEncryptionKey,
      removalPolicy: isProd ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });

    refreshWorkerFn.addEventSource(new SnsEventSource(this.refreshTopic, { deadLetterQueue: refreshDlq }));

    this.httpApi = createSecurityPlaneHttpApi(this, {
      apiName: `${prefix}-http-api`,
      deviceAuthFn,
      playbackLeaseFn,
      oauthVaultFn,
      ottEdgeFn,
      opsSignalsFn,
    });

    const oidc = createGitHubOidcDeployRole(this, 'GitHubOidcDeployRole', {
      githubOrg: props.githubOrg,
      githubRepo: props.githubRepo,
      githubOwnerId: props.githubOwnerId,
      githubRepoId: props.githubRepoId,
      allowedBranch: props.allowedBranch,
      stackPrefix: prefix,
    });

    new cdk.CfnOutput(this, 'SecurityPlaneApiUrl', {
      value: this.httpApi.apiEndpoint,
      description: 'Base HTTPS endpoint of the Security Plane API Gateway HTTP API.',
    });
    new cdk.CfnOutput(this, 'SecurityPlaneApiDomain', {
      value: cdk.Fn.select(2, cdk.Fn.split('/', this.httpApi.apiEndpoint)),
      description: 'Hostname of the Security Plane HTTP API for CloudFront HttpOrigin wiring.',
    });
    new cdk.CfnOutput(this, 'GitHubOidcDeployRoleArn', {
      value: oidc.deployRole.roleArn,
      description: 'Least-privilege GitHub Actions OIDC deploy role ARN for passwordless main deploys.',
    });
  }
}
