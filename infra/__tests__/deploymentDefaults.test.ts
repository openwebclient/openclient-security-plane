import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEPLOYMENT_DEFAULTS,
  HTTP_API_DEFAULTS,
  LAMBDA_FUNCTION_DEFAULTS,
  SHARED_LAMBDA_ENV_DEFAULTS,
} from '../deploymentDefaults.ts';

describe('deploymentDefaults', () => {
  it('should define frozen composition-root deployment identifiers and explicit CORS allowlist', () => {
    assert.equal(Object.isFrozen(DEPLOYMENT_DEFAULTS), true);
    assert.equal(DEPLOYMENT_DEFAULTS.stage, 'dev');
    assert.equal(DEPLOYMENT_DEFAULTS.awsRegion, 'us-east-1');
    assert.ok(DEPLOYMENT_DEFAULTS.stackPrefix.length > 0);
    assert.ok(DEPLOYMENT_DEFAULTS.corsAllowOrigins.includes('https://bradleyawodu.com'));
    assert.equal(DEPLOYMENT_DEFAULTS.corsAllowOrigins.includes('*'), false);
  });

  it('should freeze HTTP API, Lambda function, and shared env defaults', () => {
    assert.equal(Object.isFrozen(HTTP_API_DEFAULTS), true);
    assert.equal(HTTP_API_DEFAULTS.throttlingRateLimit, 100);
    assert.equal(HTTP_API_DEFAULTS.throttlingBurstLimit, 200);
    assert.equal(Object.isFrozen(LAMBDA_FUNCTION_DEFAULTS), true);
    assert.equal(LAMBDA_FUNCTION_DEFAULTS.memorySizeMb, 256);
    assert.equal(LAMBDA_FUNCTION_DEFAULTS.opsSignalsMemorySizeMb, 128);
    assert.equal(LAMBDA_FUNCTION_DEFAULTS.timeoutSeconds, 15);
    assert.equal(Object.isFrozen(SHARED_LAMBDA_ENV_DEFAULTS), true);
    assert.equal(SHARED_LAMBDA_ENV_DEFAULTS.audience, 'openclient-media');
    assert.equal(SHARED_LAMBDA_ENV_DEFAULTS.cloudfrontKeyPairId, 'KOPENCLIENTDEV');
  });
});
