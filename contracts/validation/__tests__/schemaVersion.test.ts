import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isSchemaVersionCompatible, parseSchemaVersion } from '../schemaVersion.ts';

describe('schemaVersion', () => {
  it('parses valid semantic version strings', () => {
    assert.deepEqual(parseSchemaVersion('1.2.3'), {
      major: 1,
      minor: 2,
      patch: 3,
      raw: '1.2.3',
    });
  });

  it('returns null for malformed version strings', () => {
    assert.equal(parseSchemaVersion('1.0'), null);
    assert.equal(parseSchemaVersion('v1.0.0'), null);
    assert.equal(parseSchemaVersion(''), null);
  });

  it('checks major-version compatibility', () => {
    assert.equal(isSchemaVersionCompatible('1.0.0', '1.0.0'), true);
    assert.equal(isSchemaVersionCompatible('1.4.2', '1.0.0'), true);
    assert.equal(isSchemaVersionCompatible('2.0.0', '1.0.0'), false);
    assert.equal(isSchemaVersionCompatible('0.9.0', '1.0.0'), false);
    assert.equal(isSchemaVersionCompatible('bad', '1.0.0'), false);
  });
});
