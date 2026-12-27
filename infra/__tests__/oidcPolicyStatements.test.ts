import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as cdk from 'aws-cdk-lib';
import { buildOidcBoundaryStatements, buildOidcDeployArns } from '../oidcPolicyStatements.ts';

describe('oidcPolicyStatements', () => {
  it('should build scoped ARNs and 3 permission-boundary statements including DenyBoundaryTampering', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'OidcStmtStack', { env: { account: '111122223333', region: 'us-east-1' } });
    const arns = buildOidcDeployArns(stack, 'sec-dev');

    assert.equal(arns.cdkBootstrapRoleArns.length, 4);
    assert.ok(arns.oidcProviderArn.includes('token.actions.githubusercontent.com'));

    const statements = buildOidcBoundaryStatements(arns);
    assert.equal(statements.length, 3);
    assert.equal(statements[2]?.sid, 'DenyBoundaryTampering');
  });
});
