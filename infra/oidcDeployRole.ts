import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';
import { buildOidcBoundaryStatements, buildOidcDeployArns } from './oidcPolicyStatements.ts';

/**
 * Repository and branch trust boundary for passwordless GitHub Actions OIDC deploys.
 */
export interface GitHubOidcDeployRoleProps {
  githubOrg: string;
  githubRepo: string;
  githubOwnerId: string;
  githubRepoId: string;
  stackPrefix: string;
  allowedBranch?: string;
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
  const prefix = props.stackPrefix.trim();

  if (!prefix) {
    throw new TypeError('createGitHubOidcDeployRole: stackPrefix is required.');
  }

  if (!/^\d+$/.test(props.githubOwnerId) || !/^\d+$/.test(props.githubRepoId)) {
    throw new Error('GitHub owner and repository IDs must be numeric to build immutable OIDC subject claims.');
  }

  const subjectClaim = `repo:${props.githubOrg}@${props.githubOwnerId}/${props.githubRepo}@${props.githubRepoId}:ref:refs/heads/${branch}`;
  const arns = buildOidcDeployArns(stack, prefix);

  const permissionBoundary = new iam.ManagedPolicy(scope, `${id}PermissionBoundary`, {
    description: `Permission boundary restricting ${prefix} CI/CD deploys to scoped stack resources.`,
    statements: buildOidcBoundaryStatements(arns),
  });

  const deployRole = new iam.Role(scope, id, {
    roleName: `${prefix}-github-oidc-deploy`,
    description: `GitHub Actions OIDC deploy role locked to ${props.githubOrg}/${props.githubRepo}@${branch} via immutable subject claims.`,
    permissionsBoundary: permissionBoundary,
    maxSessionDuration: cdk.Duration.hours(1),
    assumedBy: new iam.WebIdentityPrincipal(arns.oidcProviderArn, {
      StringEquals: { 'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com' },
      StringLike: { 'token.actions.githubusercontent.com:sub': subjectClaim },
    }),
  });

  deployRole.addToPolicy(
    new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      actions: ['cloudformation:DescribeStacks', 'cloudformation:CreateChangeSet', 'cloudformation:ExecuteChangeSet'],
      resources: [arns.scopedStackArn, arns.exactStackArn],
    }),
  );

  deployRole.addToPolicy(
    new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      actions: ['sts:AssumeRole'],
      resources: [...arns.cdkBootstrapRoleArns],
    }),
  );

  deployRole.addToPolicy(
    new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      actions: ['ssm:GetParameter'],
      resources: [arns.cdkBootstrapSsmArn],
    }),
  );

  return { permissionBoundary, deployRole };
}
