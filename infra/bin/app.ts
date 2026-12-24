#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { SecurityPlaneStack } from '../securityPlaneStack.ts';
import { DEPLOYMENT_DEFAULTS } from '../deploymentDefaults.ts';

const app = new cdk.App();

const stage = String(app.node.tryGetContext('stage') ?? process.env['STAGE'] ?? DEPLOYMENT_DEFAULTS.stage);
const githubOrg = String(app.node.tryGetContext('githubOrg') ?? DEPLOYMENT_DEFAULTS.githubOrg);
const githubRepo = String(app.node.tryGetContext('githubRepo') ?? DEPLOYMENT_DEFAULTS.githubRepo);
const githubOwnerId = String(app.node.tryGetContext('githubOwnerId') ?? DEPLOYMENT_DEFAULTS.githubOwnerId);
const githubRepoId = String(app.node.tryGetContext('githubRepoId') ?? DEPLOYMENT_DEFAULTS.githubRepoId);

new SecurityPlaneStack(app, `OpenClientSecurityPlane-${stage}`, {
  stage,
  githubOrg,
  githubRepo,
  githubOwnerId,
  githubRepoId,
  env: {
    account: process.env['CDK_DEFAULT_ACCOUNT'],
    region: process.env['CDK_DEFAULT_REGION'] ?? DEPLOYMENT_DEFAULTS.awsRegion,
  },
});
