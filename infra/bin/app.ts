#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { SecurityPlaneStack } from '../securityPlaneStack.ts';

const app = new cdk.App();
const stage = String(app.node.tryGetContext('stage') ?? process.env['STAGE'] ?? 'dev');
const githubOrg = String(app.node.tryGetContext('githubOrg') ?? 'openwebclient');
const githubRepo = String(app.node.tryGetContext('githubRepo') ?? 'openclient-security-plane');
const githubOwnerId = String(app.node.tryGetContext('githubOwnerId') ?? '370014493');
const githubRepoId = String(app.node.tryGetContext('githubRepoId') ?? '1498507500');

new SecurityPlaneStack(app, `OpenClientSecurityPlane-${stage}`, {
  stage,
  githubOrg,
  githubRepo,
  githubOwnerId,
  githubRepoId,
  env: {
    account: process.env['CDK_DEFAULT_ACCOUNT'],
    region: process.env['CDK_DEFAULT_REGION'] ?? 'us-east-1',
  },
});
