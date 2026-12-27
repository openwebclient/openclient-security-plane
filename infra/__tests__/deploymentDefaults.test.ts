import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEPLOYMENT_DEFAULTS } from '../deploymentDefaults.ts';

describe('deploymentDefaults', () => {
  it('should define frozen composition-root deployment identifiers and explicit CORS allowlist', () => {
    assert.equal(Object.isFrozen(DEPLOYMENT_DEFAULTS), true);
    assert.equal(DEPLOYMENT_DEFAULTS.stage, 'dev');
    assert.equal(DEPLOYMENT_DEFAULTS.awsRegion, 'us-east-1');
    assert.ok(DEPLOYMENT_DEFAULTS.stackPrefix.length > 0);
    assert.ok(DEPLOYMENT_DEFAULTS.corsAllowOrigins.includes('https://bradleyawodu.com'));
    assert.equal(DEPLOYMENT_DEFAULTS.corsAllowOrigins.includes('*'), false);
  });
});
