import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSecurityPlaneApp } from '../app.ts';

describe('infra/bin/app', () => {
  it('should synthesize a CDK App using context overrides and environment coordinates', () => {
    const app = createSecurityPlaneApp(
      { STAGE: 'stg', CDK_DEFAULT_ACCOUNT: '111122223333', CDK_DEFAULT_REGION: 'us-east-1' },
      { stackPrefix: 'custom-sec', githubOrg: 'openclient', githubRepo: 'custom-plane' },
    );

    const stack = app.node.tryFindChild('OpenClientSecurityPlane-stg');
    assert.ok(stack, 'Expected OpenClientSecurityPlane-stg stack on synthesized App');
  });
});
