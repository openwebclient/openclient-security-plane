import * as cdk from 'aws-cdk-lib';
import type * as iam from 'aws-cdk-lib/aws-iam';
import type * as kms from 'aws-cdk-lib/aws-kms';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { SnsEventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import * as logs from 'aws-cdk-lib/aws-logs';
import type * as sns from 'aws-cdk-lib/aws-sns';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import type { Construct } from 'constructs';
import { LAMBDA_FUNCTION_DEFAULTS } from './deploymentDefaults.ts';
import type { SecurityPlaneRoles } from './roleFactory.ts';

/** Parameters for provisioning the six least-privilege Node.js 24 ARM64 Lambda functions and refresh DLQ. */
export interface LambdaFunctionsFactoryOptions {
  readonly prefix: string;
  readonly assetPath: string;
  readonly isProduction: boolean;
  readonly maxConcurrency: number;
  readonly dlqRetentionDays: number;
  readonly sharedEnv: Readonly<Record<string, string>>;
  readonly vaultEncryptionKey: kms.IKey;
  readonly refreshTopic: sns.ITopic;
  readonly roles: SecurityPlaneRoles;
}

/** Synthesized Lambda functions and dead-letter queue for the Security Plane stack. */
export interface SecurityPlaneLambdaFunctions {
  readonly deviceAuthFn: lambda.Function;
  readonly playbackLeaseFn: lambda.Function;
  readonly oauthVaultFn: lambda.Function;
  readonly refreshWorkerFn: lambda.Function;
  readonly ottEdgeFn: lambda.Function;
  readonly opsSignalsFn: lambda.Function;
  readonly featureFlagsFn: lambda.Function;
  readonly profilePrefsFn: lambda.Function;
  readonly ingestIntakeFn: lambda.Function;
  readonly refreshDlq: sqs.Queue;
}

/** Provisions bounded ARM64 Node.js 24 Lambda functions, CloudWatch log groups, and SNS DLQ wiring. */
export function createSecurityPlaneLambdaFunctions(
  scope: Construct,
  opts: LambdaFunctionsFactoryOptions,
): SecurityPlaneLambdaFunctions {
  const logRetention = opts.isProduction ? logs.RetentionDays.ONE_MONTH : logs.RetentionDays.ONE_WEEK;
  const code = lambda.Code.fromAsset(opts.assetPath);

  const makeFn = (
    fnId: string,
    name: string,
    handler: string,
    role: iam.Role,
    memorySize: number = LAMBDA_FUNCTION_DEFAULTS.memorySizeMb,
  ): lambda.Function => {
    const logGroup = new logs.LogGroup(scope, `${fnId}Logs`, {
      logGroupName: `/aws/lambda/${name}`,
      retention: logRetention,
      removalPolicy: opts.isProduction ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });

    return new lambda.Function(scope, fnId, {
      functionName: name,
      runtime: lambda.Runtime.NODEJS_24_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize,
      timeout: cdk.Duration.seconds(LAMBDA_FUNCTION_DEFAULTS.timeoutSeconds),
      reservedConcurrentExecutions: opts.maxConcurrency,
      handler,
      code,
      role,
      logGroup,
      environment: { ...opts.sharedEnv },
    });
  };

  const deviceAuthFn = makeFn('DeviceAuthFn', `${opts.prefix}-device-auth`, 'src/aws/lambdaEntrypoints.deviceAuthHandler', opts.roles.deviceAuthRole);
  const playbackLeaseFn = makeFn('PlaybackLeaseFn', `${opts.prefix}-playback-lease`, 'src/aws/lambdaEntrypoints.playbackLeaseHandler', opts.roles.playbackLeaseRole);
  const oauthVaultFn = makeFn('OAuthVaultApiFn', `${opts.prefix}-oauth-vault`, 'src/aws/lambdaEntrypoints.oauthVaultHandler', opts.roles.oauthVaultRole);
  const refreshWorkerFn = makeFn('OAuthRefreshWorkerFn', `${opts.prefix}-oauth-refresh-worker`, 'src/aws/lambdaEntrypoints.oauthRefreshWorkerHandler', opts.roles.oauthRefreshWorkerRole);
  const ottEdgeFn = makeFn('OttEdgeApiFn', `${opts.prefix}-ott-edge`, 'src/aws/lambdaEntrypoints.ottEdgeHandler', opts.roles.ottEdgeRole);

  const opsSignalsFn = makeFn(
    'OpsSignalsFn',
    `${opts.prefix}-ops-signals`,
    'src/aws/lambdaEntrypoints.opsSignalsHandler',
    opts.roles.opsSignalsRole,
    LAMBDA_FUNCTION_DEFAULTS.opsSignalsMemorySizeMb,
  );

  const featureFlagsFn = makeFn('FeatureFlagsFn', `${opts.prefix}-feature-flags`, 'src/aws/lambdaEntrypoints.featureFlagsHandler', opts.roles.featureFlagsRole);
  const profilePrefsFn = makeFn('ProfilePrefsFn', `${opts.prefix}-profile-prefs`, 'src/aws/lambdaEntrypoints.profilePrefsHandler', opts.roles.profilePrefsRole);
  const ingestIntakeFn = makeFn('IngestIntakeFn', `${opts.prefix}-ingest-intake`, 'src/aws/lambdaEntrypoints.ingestIntakeHandler', opts.roles.ingestIntakeRole);

  const refreshDlq = new sqs.Queue(scope, 'OAuthRefreshDlq', {
    queueName: `${opts.prefix}-oauth-refresh-dlq`,
    retentionPeriod: cdk.Duration.days(opts.dlqRetentionDays),
    encryptionMasterKey: opts.vaultEncryptionKey,
    removalPolicy: opts.isProduction ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
  });

  refreshWorkerFn.addEventSource(new SnsEventSource(opts.refreshTopic, { deadLetterQueue: refreshDlq }));

  return { deviceAuthFn, playbackLeaseFn, oauthVaultFn, refreshWorkerFn, ottEdgeFn, opsSignalsFn, featureFlagsFn, profilePrefsFn, ingestIntakeFn, refreshDlq };
}
