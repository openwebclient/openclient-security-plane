import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INGEST_CONTRACT_NAMES } from '../../types/index.ts';
import { INGEST_SCHEMAS, JSON_SCHEMA_DRAFT_2020_12 } from '../index.ts';

describe('INGEST_SCHEMAS', () => {
  it('defines Draft 2020-12 closed schemas for all six canonical contracts', () => {
    assert.equal(Object.keys(INGEST_SCHEMAS).length, 6);

    for (const name of INGEST_CONTRACT_NAMES) {
      const schema = INGEST_SCHEMAS[name];
      assert.equal(schema.$schema, JSON_SCHEMA_DRAFT_2020_12);
      assert.equal(schema.title, name);
      assert.equal(schema.type, 'object');
      assert.equal(schema.additionalProperties, false);
      assert.ok(schema.required.includes('schemaVersion'));
      assert.ok(schema.$id.endsWith(`/${name}.schema.json`));
    }
  });
});
