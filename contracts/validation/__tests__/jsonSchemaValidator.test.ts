import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MEDIA_ASSET_SCHEMA, PROBE_RESULT_SCHEMA } from '../../schemas/index.ts';
import { VALID_MEDIA_ASSET, VALID_PROBE_RESULT } from '../../__fixtures__/index.ts';
import { isPlainRecord, validateAgainstSchema } from '../jsonSchemaValidator.ts';

describe('jsonSchemaValidator', () => {
  it('identifies plain records vs primitives and arrays', () => {
    assert.equal(isPlainRecord({ a: 1 }), true);
    assert.equal(isPlainRecord([]), false);
    assert.equal(isPlainRecord(null), false);
    assert.equal(isPlainRecord('str'), false);
  });

  it('validates canonical objects with zero issues', () => {
    assert.deepEqual(validateAgainstSchema(VALID_MEDIA_ASSET, MEDIA_ASSET_SCHEMA), []);
    assert.deepEqual(validateAgainstSchema(VALID_PROBE_RESULT, PROBE_RESULT_SCHEMA), []);
  });

  it('reports type, pattern, format, minimum, and array bounds violations', () => {
    const invalidProbe = {
      ...VALID_PROBE_RESULT,
      durationMs: 0,
      probedAt: 'not-a-date',
      streams: [],
    };
    const issues = validateAgainstSchema(invalidProbe, PROBE_RESULT_SCHEMA);
    const keywords = issues.map((i) => i.keyword);
    assert.ok(keywords.includes('minimum'));
    assert.ok(keywords.includes('format'));
    assert.ok(keywords.includes('minItems'));
  });

  it('rejects non-object root values and unexpected properties', () => {
    assert.equal(validateAgainstSchema('not-an-object', MEDIA_ASSET_SCHEMA)[0]?.keyword, 'type');

    const withExtra = { ...VALID_MEDIA_ASSET, extra: 'nope' };
    const issues = validateAgainstSchema(withExtra, MEDIA_ASSET_SCHEMA);
    assert.equal(issues[0]?.keyword, 'additionalProperties');
  });
});
