#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { SecurityPlaneStack } from '../securityPlaneStack.ts';

const app = new cdk.App();

/** Composition-root defaults for this repository; override via CDK `-c` context or `STAGE`. */
const DEFAULT_STAGE = 'dev';
const DEFAULT_GITHUB_ORG = 'openwebclient';
const DEFAULT_GITHUB_REPO = 'openclient-security-plane';
const DEFAULT_GITHUB_OWNER_ID = '370014493';
const DEFAULT_GITHUB_REPO_ID = '1498507500';
const DEFAULT_AWS_REGION = 'us-east-1';

const stage = String(app.node.tryGetContext('stage') ?? process.env['STAGE'] ?? DEFAULT_STAGE);
const githubOrg = String(app.node.tryGetContext('githubOrg') ?? DEFAULT_GITHUB_ORG);
const githubRepo = String(app.node.tryGetContext('githubRepo') ?? DEFAULT_GITHUB_REPO);
const githubOwnerId = String(app.node.tryGetContext('githubOwnerId') ?? DEFAULT_GITHUB_OWNER_ID);
const githubRepoId = String(app.node.tryGetContext('githubRepoId') ?? DEFAULT_GITHUB_REPO_ID);

new SecurityPlaneStack(app, `OpenClientSecurityPlane-${stage}`, {
  stage,
  githubOrg,
  githubRepo,
  githubOwnerId,
  githubRepoId,
  env: {
    account: process.env['CDK_DEFAULT_ACCOUNT'],
    region: process.env['CDK_DEFAULT_REGION'] ?? DEFAULT_AWS_REGION,
  },
});
