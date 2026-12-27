#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cdk from 'aws-cdk-lib';
import { DEPLOYMENT_DEFAULTS } from '#infra/deploymentDefaults';
import { SecurityPlaneStack } from '#infra/securityPlaneStack';

/**
 * Instantiates the CDK `App` and wires `SecurityPlaneStack` from CDK context,
 * environment variables, and repository composition-root defaults.
 */
export function createSecurityPlaneApp(
  env: Readonly<Record<string, string | undefined>> = process.env,
  context?: Record<string, unknown>,
): cdk.App {
  const app = new cdk.App(context ? { context } : undefined);

  const stage = String(app.node.tryGetContext('stage') ?? env['STAGE'] ?? DEPLOYMENT_DEFAULTS.stage);
  const stackPrefix = String(app.node.tryGetContext('stackPrefix') ?? DEPLOYMENT_DEFAULTS.stackPrefix);
  const allowedBranch = String(app.node.tryGetContext('allowedBranch') ?? DEPLOYMENT_DEFAULTS.allowedBranch);

  const githubOrg = String(app.node.tryGetContext('githubOrg') ?? DEPLOYMENT_DEFAULTS.githubOrg);
  const githubRepo = String(app.node.tryGetContext('githubRepo') ?? DEPLOYMENT_DEFAULTS.githubRepo);
  const githubOwnerId = String(app.node.tryGetContext('githubOwnerId') ?? DEPLOYMENT_DEFAULTS.githubOwnerId);
  const githubRepoId = String(app.node.tryGetContext('githubRepoId') ?? DEPLOYMENT_DEFAULTS.githubRepoId);

  const account = env['CDK_DEFAULT_ACCOUNT'];
  const region = env['CDK_DEFAULT_REGION'] ?? DEPLOYMENT_DEFAULTS.awsRegion;

  new SecurityPlaneStack(app, `OpenClientSecurityPlane-${stage}`, {
    stage,
    stackPrefix,
    allowedBranch,
    githubOrg,
    githubRepo,
    githubOwnerId,
    githubRepoId,
    corsAllowOrigins: DEPLOYMENT_DEFAULTS.corsAllowOrigins,
    env: {
      ...(account !== undefined ? { account } : {}),
      region,
    },
  });

  return app;
}

const isEntrypoint = process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  createSecurityPlaneApp();
}
