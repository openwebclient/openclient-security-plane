import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';

/**
 * Configuration for creating a dedicated per-function least-privilege Lambda execution role.
 */
export interface ScopedLambdaRoleProps {
  functionName: string;
  description: string;
  statements: ReadonlyArray<iam.PolicyStatement>;
}

/**
 * Builds an IAM statement granting DynamoDB access strictly constrained by
 * `dynamodb:LeadingKeys` partition prefixes and the single table ARN.
 */
export function buildDynamoPartitionPolicy(
  tableArn: string,
  actions: ReadonlyArray<string>,
  leadingKeyPrefixes: ReadonlyArray<string>,
): iam.PolicyStatement {
  return new iam.PolicyStatement({
    effect: iam.Effect.ALLOW,
    actions: [...actions],
    resources: [tableArn],
    conditions: {
      'ForAllValues:StringLike': {
        'dynamodb:LeadingKeys': [...leadingKeyPrefixes],
      },
      Null: {
        'dynamodb:LeadingKeys': 'false',
      },
    },
  });
}

/**
 * Builds an IAM statement scoped to one explicit KMS key ARN and narrow cryptographic actions.
 */
export function buildKmsScopedPolicy(
  keyArn: string,
  actions: ReadonlyArray<string>,
): iam.PolicyStatement {
  return new iam.PolicyStatement({
    effect: iam.Effect.ALLOW,
    actions: [...actions],
    resources: [keyArn],
  });
}

/**
 * Creates a dedicated Lambda IAM role without wildcard managed policies,
 * scoping CloudWatch Logs strictly to the function's own log group ARN.
 */
export function createScopedLambdaRole(
  scope: Construct,
  id: string,
  props: ScopedLambdaRoleProps,
): iam.Role {
  const stack = cdk.Stack.of(scope);
  const logGroupArn = stack.formatArn({
    service: 'logs',
    resource: 'log-group',
    arnFormat: cdk.ArnFormat.COLON_RESOURCE_NAME,
    resourceName: `/aws/lambda/${props.functionName}:*`,
  });

  const role = new iam.Role(scope, id, {
    assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
    description: props.description,
  });

  role.addToPolicy(
    new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      actions: ['logs:CreateLogGroup', 'logs:CreateLogStream', 'logs:PutLogEvents'],
      resources: [logGroupArn],
    }),
  );

  for (const statement of props.statements) {
    role.addToPolicy(statement);
  }

  return role;
}
