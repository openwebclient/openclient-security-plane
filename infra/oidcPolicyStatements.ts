import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';

/**
 * Resolved ARN bundle used to construct least-privilege OIDC deploy permission boundaries.
 */
export interface OidcDeployArns {
  readonly oidcProviderArn: string;
  readonly scopedStackArn: string;
  readonly exactStackArn: string;
  readonly cdkBootstrapSsmArn: string;
  readonly cdkBootstrapRoleArns: readonly string[];
  readonly scopedLambdaArn: string;
  readonly scopedRoleArn: string;
}

/** Builds scoped ARNs for a GitHub Actions OIDC deploy role and permission boundary. */
export function buildOidcDeployArns(stack: cdk.Stack, stackPrefix: string): OidcDeployArns {
  const bootstrapRoles = [
    `cdk-hnb659fds-deploy-role-${stack.account}-${stack.region}`,
    `cdk-hnb659fds-file-publishing-role-${stack.account}-${stack.region}`,
    `cdk-hnb659fds-image-publishing-role-${stack.account}-${stack.region}`,
    `cdk-hnb659fds-lookup-role-${stack.account}-${stack.region}`,
  ].map((roleName) =>
    stack.formatArn({ service: 'iam', region: '', resource: 'role', resourceName: roleName }),
  );

  return {
    oidcProviderArn: stack.formatArn({
      service: 'iam',
      region: '',
      resource: 'oidc-provider',
      resourceName: 'token.actions.githubusercontent.com',
    }),
    scopedStackArn: stack.formatArn({ service: 'cloudformation', resource: 'stack', resourceName: `${stackPrefix}*/*` }),
    exactStackArn: stack.formatArn({ service: 'cloudformation', resource: 'stack', resourceName: `${stack.stackName}/*` }),
    cdkBootstrapSsmArn: stack.formatArn({ service: 'ssm', resource: 'parameter', resourceName: 'cdk-bootstrap/hnb659fds/version' }),
    cdkBootstrapRoleArns: bootstrapRoles,
    scopedLambdaArn: stack.formatArn({
      service: 'lambda',
      resource: 'function',
      arnFormat: cdk.ArnFormat.COLON_RESOURCE_NAME,
      resourceName: `${stackPrefix}*`,
    }),
    scopedRoleArn: stack.formatArn({ service: 'iam', region: '', resource: 'role', resourceName: `${stackPrefix}*` }),
  };
}

/** Builds IAM permission-boundary statements capping CI/CD deploys to scoped stack resources. */
export function buildOidcBoundaryStatements(arns: OidcDeployArns): iam.PolicyStatement[] {
  return [
    new iam.PolicyStatement({
      sid: 'AllowScopedStackAndLambdaDeploy',
      effect: iam.Effect.ALLOW,
      actions: ['cloudformation:DescribeStacks', 'cloudformation:CreateChangeSet', 'cloudformation:ExecuteChangeSet', 'lambda:UpdateFunctionCode'],
      resources: [arns.scopedStackArn, arns.exactStackArn, arns.scopedLambdaArn],
    }),
    new iam.PolicyStatement({
      sid: 'AllowScopedCdkBootstrapAssumeAndVersionRead',
      effect: iam.Effect.ALLOW,
      actions: ['sts:AssumeRole', 'ssm:GetParameter'],
      resources: [...arns.cdkBootstrapRoleArns, arns.cdkBootstrapSsmArn],
    }),
    new iam.PolicyStatement({
      sid: 'DenyBoundaryTampering',
      effect: iam.Effect.DENY,
      actions: ['iam:DeleteRolePermissionsBoundary', 'iam:PutRolePermissionsBoundary'],
      resources: [arns.scopedRoleArn],
    }),
  ];
}
