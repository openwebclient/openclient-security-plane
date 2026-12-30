import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildEvaluationContext,
  isRecord,
  isSignedConfigBundle,
  readOptionalString,
} from '../featureFlagControllerHelpers.ts';

describe('featureFlagControllerHelpers', () => {
  it('validates records, optional strings, evaluation contexts, and signed bundle shapes', () => {
    assert.equal(isRecord({ a: 1 }), true);
    assert.equal(isRecord([]), false);
    assert.equal(readOptionalString({ actor: 'alice' }, 'actor'), 'alice');
    assert.equal(readOptionalString({ actor: '  ' }, 'actor'), undefined);

    assert.deepEqual(buildEvaluationContext({ releaseChannel: 'canary', userId: 'u1' }), {
      releaseChannel: 'canary',
      userId: 'u1',
    });
    assert.equal(buildEvaluationContext({ releaseChannel: 'invalid' }), null);

    assert.equal(
      isSignedConfigBundle({
        signatureJwt: 'jwt',
        digestSha256: 'abc',
        releaseChannel: 'stable',
        flags: {},
        configs: {},
      }),
      true,
    );
    assert.equal(isSignedConfigBundle({ signatureJwt: 'jwt' }), false);
  });
});
