import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isServiceCliFlag, SERVICE_CLI_FLAGS } from '../index.ts';

describe('SERVICE_CLI_FLAGS', () => {
  it('exposes frozen canonical CLI flags', () => {
    assert.equal(Object.isFrozen(SERVICE_CLI_FLAGS), true);
    assert.equal(SERVICE_CLI_FLAGS.HELP, '--help');
    assert.equal(SERVICE_CLI_FLAGS.HELP_SHORT, '-h');
    assert.equal(SERVICE_CLI_FLAGS.INPUT, '--input');
  });

  it('validates flags with isServiceCliFlag', () => {
    for (const flag of Object.values(SERVICE_CLI_FLAGS)) {
      assert.equal(isServiceCliFlag(flag), true);
    }

    assert.equal(isServiceCliFlag('--unknown'), false);
    assert.equal(isServiceCliFlag(null), false);
    assert.equal(isServiceCliFlag(42), false);
  });
});
