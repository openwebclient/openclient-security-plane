import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';

/**
 * Repository and branch trust boundary for passwordless GitHub Actions OIDC deploys.
 */
export interface GitHubOidcDeployRoleProps {
  githubOrg: string;
  githubRepo: string;
  githubOwnerId: string;
  githubRepoId: string;
  allowedBranch?: string;
  stackPrefix?: string;
}

/**
 * Synthesized GitHub OIDC deploy role paired with its mandatory IAM Permission Boundary.
 */
export interface GitHubOidcDeployBundle {
  readonly permissionBoundary: iam.ManagedPolicy;
  readonly deployRole: iam.Role;
}

/**
 * Provisions a GitHub Actions OIDC deploy role locked to a single repository and branch,
 * constrained by an explicit IAM Permission Boundary (zero static AWS access keys).
 */
export function createGitHubOidcDeployRole(
  scope: Construct,
  id: string,
  props: GitHubOidcDeployRoleProps,
): GitHubOidcDeployBundle {
  const stack = cdk.Stack.of(scope);
  const branch = props.allowedBranch ?? 'main';
  const prefix = props.stackPrefix ?? 'openclient-security-plane';

  if (!/^\d+$/.test(props.githubOwnerId) || !/^\d+$/.test(props.githubRepoId)) {
    throw new Error('GitHub owner and repository IDs must be numeric to build immutable OIDC subject claims.');
  }

  const subjectClaim = `repo:${props.githubOrg}@${props.githubOwnerId}/${props.githubRepo}@${props.githubRepoId}:ref:refs/heads/${branch}`;

  const oidcProviderArn = stack.formatArn({
    service: 'iam',
    region: '',
    resource: 'oidc-provider',
    resourceName: 'token.actions.githubusercontent.com',
  });

  const scopedStackArn = stack.formatArn({
    service: 'cloudformation',
    resource: 'stack',
    resourceName: `${prefix}*/*`,
  });

  const exactStackArn = stack.formatArn({
    service: 'cloudformation',
    resource: 'stack',
    resourceName: `${stack.stackName}/*`,
  });

  const cdkBootstrapSsmArn = stack.formatArn({
    service: 'ssm',
    resource: 'parameter',
    resourceName: 'cdk-bootstrap/hnb659fds/version',
  });

  const cdkBootstrapRoleArns = [
    `cdk-hnb659fds-deploy-role-${stack.account}-${stack.region}`,
    `cdk-hnb659fds-file-publishing-role-${stack.account}-${stack.region}`,
    `cdk-hnb659fds-image-publishing-role-${stack.account}-${stack.region}`,
    `cdk-hnb659fds-lookup-role-${stack.account}-${stack.region}`,
  ].map((roleName) =>
    stack.formatArn({
      service: 'iam',
      region: '',
      resource: 'role',
      resourceName: roleName,
    }),
  );

  const scopedLambdaArn = stack.formatArn({
    service: 'lambda',
    resource: 'function',
    arnFormat: cdk.ArnFormat.COLON_RESOURCE_NAME,
    resourceName: `${prefix}*`,
  });

  const permissionBoundary = new iam.ManagedPolicy(scope, `${id}PermissionBoundary`, {
    description: `Permission boundary restricting ${prefix} CI/CD deploys to scoped stack resources.`,
    statements: [
      new iam.PolicyStatement({
        sid: 'AllowScopedStackAndLambdaDeploy',
        effect: iam.Effect.ALLOW,
        actions: ['cloudformation:DescribeStacks', 'cloudformation:CreateChangeSet', 'cloudformation:ExecuteChangeSet', 'lambda:UpdateFunctionCode'],
        resources: [scopedStackArn, exactStackArn, scopedLambdaArn],
      }),
      new iam.PolicyStatement({
        sid: 'AllowScopedCdkBootstrapAssumeAndVersionRead',
        effect: iam.Effect.ALLOW,
        actions: ['sts:AssumeRole', 'ssm:GetParameter'],
        resources: [...cdkBootstrapRoleArns, cdkBootstrapSsmArn],
      }),
      new iam.PolicyStatement({
        sid: 'DenyBoundaryTampering',
        effect: iam.Effect.DENY,
        actions: ['iam:DeleteRolePermissionsBoundary', 'iam:PutRolePermissionsBoundary'],
        resources: [stack.formatArn({ service: 'iam', region: '', resource: 'role', resourceName: `${prefix}*` })],
      }),
    ],
  });

  const deployRole = new iam.Role(scope, id, {
    roleName: `${prefix}-github-oidc-deploy`,
    description: `GitHub Actions OIDC deploy role locked to ${props.githubOrg}/${props.githubRepo}@${branch} via immutable subject claims.`,
    permissionsBoundary: permissionBoundary,
    maxSessionDuration: cdk.Duration.hours(1),
    assumedBy: new iam.WebIdentityPrincipal(oidcProviderArn, {
      StringEquals: { 'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com' },
      StringLike: { 'token.actions.githubusercontent.com:sub': subjectClaim },
    }),
  });

  deployRole.addToPolicy(
    new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      actions: ['cloudformation:DescribeStacks', 'cloudformation:CreateChangeSet', 'cloudformation:ExecuteChangeSet'],
      resources: [scopedStackArn, exactStackArn],
    }),
  );

  deployRole.addToPolicy(
    new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      actions: ['sts:AssumeRole'],
      resources: cdkBootstrapRoleArns,
    }),
  );

  deployRole.addToPolicy(
    new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      actions: ['ssm:GetParameter'],
      resources: [cdkBootstrapSsmArn],
    }),
  );

  return { permissionBoundary, deployRole };
}
