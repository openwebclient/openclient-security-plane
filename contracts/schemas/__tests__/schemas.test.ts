import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INGEST_CONTRACT_NAMES } from '../../types/index.ts';
import {
  INGEST_SCHEMAS,
  isJsonSchemaType,
  JSON_SCHEMA_DRAFT_2020_12,
  JSON_SCHEMA_TYPES,
} from '../index.ts';

describe('INGEST_SCHEMAS', () => {
  it('defines Draft 2020-12 closed schemas for all six canonical contracts', () => {
    assert.equal(Object.keys(INGEST_SCHEMAS).length, 6);

    for (const name of INGEST_CONTRACT_NAMES) {
      const schema = INGEST_SCHEMAS[name];
      assert.equal(schema.$schema, JSON_SCHEMA_DRAFT_2020_12);
      assert.equal(schema.title, name);
      assert.equal(schema.type, JSON_SCHEMA_TYPES.OBJECT);
      assert.equal(schema.additionalProperties, false);
      assert.ok(schema.required.includes('schemaVersion'));
      assert.ok(schema.$id.endsWith(`/${name}.schema.json`));
    }
  });

  it('freezes JSON_SCHEMA_TYPES and validates discriminants via isJsonSchemaType', () => {
    assert.equal(Object.isFrozen(JSON_SCHEMA_TYPES), true);
    for (const typeName of Object.values(JSON_SCHEMA_TYPES)) {
      assert.equal(isJsonSchemaType(typeName), true);
    }
    assert.equal(isJsonSchemaType('float'), false);
    assert.equal(isJsonSchemaType(null), false);
    assert.equal(isJsonSchemaType(42), false);
  });
});
