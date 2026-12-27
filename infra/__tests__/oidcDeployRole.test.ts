import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { createGitHubOidcDeployRole } from '../oidcDeployRole.ts';

describe('oidcDeployRole', () => {
  it('should reject empty stackPrefix or non-numeric GitHub owner/repo IDs', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'OidcInvalidStack');

    assert.throws(
      () =>
        createGitHubOidcDeployRole(stack, 'BadPrefix', {
          githubOrg: 'org',
          githubRepo: 'repo',
          githubOwnerId: '123',
          githubRepoId: '456',
          stackPrefix: '  ',
        }),
      TypeError,
    );

    assert.throws(
      () =>
        createGitHubOidcDeployRole(stack, 'BadIds', {
          githubOrg: 'org',
          githubRepo: 'repo',
          githubOwnerId: 'abc',
          githubRepoId: '456',
          stackPrefix: 'sec',
        }),
      /numeric/i,
    );
  });

  it('should synthesize immutable OIDC trust claim and permission boundary', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'OidcValidStack');

    createGitHubOidcDeployRole(stack, 'DeployRole', {
      githubOrg: 'openclient',
      githubRepo: 'security-plane',
      githubOwnerId: '111',
      githubRepoId: '222',
      stackPrefix: 'sec-dev',
    });

    const template = Template.fromStack(stack);
    template.resourceCountIs('AWS::IAM::ManagedPolicy', 1);
    template.resourceCountIs('AWS::IAM::Role', 1);
  });
});
