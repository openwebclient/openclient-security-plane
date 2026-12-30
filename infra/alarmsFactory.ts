import * as cdk from 'aws-cdk-lib';
import type * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import type * as lambda from 'aws-cdk-lib/aws-lambda';
import type * as sqs from 'aws-cdk-lib/aws-sqs';
import type { Construct } from 'constructs';

/** Inputs required to provision CloudWatch alarms-as-code for the Security Plane stack. */
export interface AlarmsFactoryOptions {
  readonly prefix: string;
  readonly httpApi: apigwv2.HttpApi;
  readonly table: dynamodb.Table;
  readonly deviceAuthFn: lambda.Function;
  readonly playbackLeaseFn: lambda.Function;
  readonly oauthVaultFn: lambda.Function;
  readonly refreshDlq: sqs.Queue;
}

/** Synthesized CloudWatch alarms monitoring API 5xx, Lambda errors, DLQ depth, and DynamoDB errors. */
export interface SecurityPlaneAlarms {
  readonly httpApi5xxAlarm: cloudwatch.Alarm;
  readonly deviceAuthErrorsAlarm: cloudwatch.Alarm;
  readonly playbackLeaseErrorsAlarm: cloudwatch.Alarm;
  readonly oauthVaultErrorsAlarm: cloudwatch.Alarm;
  readonly refreshDlqDepthAlarm: cloudwatch.Alarm;
  readonly dynamoSystemErrorsAlarm: cloudwatch.Alarm;
}

/**
 * Provisions CloudWatch alarms-as-code for API 5xx, critical Lambda errors,
 * OAuth refresh DLQ depth, and DynamoDB system errors.
 */
export function createSecurityPlaneAlarms(
  scope: Construct,
  opts: AlarmsFactoryOptions,
): SecurityPlaneAlarms {
  const httpApi5xxAlarm = new cloudwatch.Alarm(scope, 'HttpApi5xxAlarm', {
    alarmName: `${opts.prefix}-http-api-5xx`,
    alarmDescription: 'Triggers when API Gateway HTTP API returns >= 5 5xx responses in 5 minutes.',
    metric: new cloudwatch.Metric({
      namespace: 'AWS/ApiGateway',
      metricName: '5xx',
      dimensionsMap: { ApiId: opts.httpApi.apiId },
      statistic: 'Sum',
      period: cdk.Duration.minutes(5),
    }),
    threshold: 5,
    evaluationPeriods: 1,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  });

  const makeLambdaErrorAlarm = (id: string, name: string, fn: lambda.Function): cloudwatch.Alarm =>
    new cloudwatch.Alarm(scope, id, {
      alarmName: `${opts.prefix}-${name}-errors`,
      alarmDescription: `Triggers when ${name} Lambda records >= 1 error in 5 minutes.`,
      metric: fn.metricErrors({ period: cdk.Duration.minutes(5), statistic: 'Sum' }),
      threshold: 1,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });

  const deviceAuthErrorsAlarm = makeLambdaErrorAlarm('DeviceAuthErrorsAlarm', 'device-auth', opts.deviceAuthFn);
  const playbackLeaseErrorsAlarm = makeLambdaErrorAlarm('PlaybackLeaseErrorsAlarm', 'playback-lease', opts.playbackLeaseFn);
  const oauthVaultErrorsAlarm = makeLambdaErrorAlarm('OAuthVaultErrorsAlarm', 'oauth-vault', opts.oauthVaultFn);

  const refreshDlqDepthAlarm = new cloudwatch.Alarm(scope, 'OAuthRefreshDlqDepthAlarm', {
    alarmName: `${opts.prefix}-oauth-refresh-dlq-depth`,
    alarmDescription: 'Triggers when OAuth refresh DLQ has >= 1 visible message.',
    metric: opts.refreshDlq.metricApproximateNumberOfMessagesVisible({
      period: cdk.Duration.minutes(5),
      statistic: 'Maximum',
    }),
    threshold: 1,
    evaluationPeriods: 1,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  });

  const dynamoSystemErrorsAlarm = new cloudwatch.Alarm(scope, 'DynamoSystemErrorsAlarm', {
    alarmName: `${opts.prefix}-dynamodb-system-errors`,
    alarmDescription: 'Triggers when DynamoDB table records >= 1 SystemErrors event in 5 minutes.',
    metric: opts.table.metricSystemErrorsForOperations({
      operations: [
        dynamodb.Operation.GET_ITEM,
        dynamodb.Operation.PUT_ITEM,
        dynamodb.Operation.QUERY,
        dynamodb.Operation.DELETE_ITEM,
      ],
      period: cdk.Duration.minutes(5),
      statistic: 'Sum',
    }),
    threshold: 1,
    evaluationPeriods: 1,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  });

  return {
    httpApi5xxAlarm,
    deviceAuthErrorsAlarm,
    playbackLeaseErrorsAlarm,
    oauthVaultErrorsAlarm,
    refreshDlqDepthAlarm,
    dynamoSystemErrorsAlarm,
  };
}
