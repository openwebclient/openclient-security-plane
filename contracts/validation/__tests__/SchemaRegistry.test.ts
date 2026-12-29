import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  EMPTY_OBJECT_INPUT,
  INCOMPATIBLE_VERSION_MEDIA_ASSET,
  INVALID_EXTRA_FIELD_MEDIA_ASSET,
  LEGACY_UNVERSIONED_MEDIA_ASSET,
  VALID_INGEST_ERROR,
  VALID_MEDIA_ASSET,
  VALID_PACKAGING_PROFILE,
  VALID_PROBE_RESULT,
  VALID_PUBLISHED_MANIFEST,
  VALID_TRANSCODE_JOB,
} from '../../__fixtures__/index.ts';
import { createDefaultSchemaRegistry, SchemaRegistry } from '../SchemaRegistry.ts';

describe('SchemaRegistry', () => {
  it('validates all six canonical ingestion contracts', () => {
    const registry = createDefaultSchemaRegistry();
    assert.equal(registry.listSchemas().length, 6);
    assert.equal(registry.hasSchema('MediaAsset'), true);
    assert.equal(registry.getSchema('MediaAsset').schemaVersion, '1.0.0');

    assert.deepEqual(registry.assertValid('MediaAsset', VALID_MEDIA_ASSET), VALID_MEDIA_ASSET);
    assert.deepEqual(registry.assertValid('ProbeResult', VALID_PROBE_RESULT), VALID_PROBE_RESULT);
    assert.deepEqual(registry.assertValid('TranscodeJob', VALID_TRANSCODE_JOB), VALID_TRANSCODE_JOB);
    assert.deepEqual(registry.assertValid('PackagingProfile', VALID_PACKAGING_PROFILE), VALID_PACKAGING_PROFILE);
    assert.deepEqual(registry.assertValid('PublishedManifest', VALID_PUBLISHED_MANIFEST), VALID_PUBLISHED_MANIFEST);
    assert.deepEqual(registry.assertValid('IngestError', VALID_INGEST_ERROR), VALID_INGEST_ERROR);
  });

  it('fails closed on empty, null, legacy-unversioned, and incompatible-version inputs', () => {
    const registry = createDefaultSchemaRegistry();

    const nullRes = registry.validate('MediaAsset', null, { hop: 'ingress' });
    assert.equal(nullRes.ok, false);
    if (!nullRes.ok) {
      assert.equal(nullRes.error.code, 'INVALID_CONTRACT_INPUT');
      assert.equal(nullRes.error.hop, 'ingress');
    }

    const emptyRes = registry.validate('MediaAsset', EMPTY_OBJECT_INPUT);
    assert.equal(emptyRes.ok, false);
    if (!emptyRes.ok) {
      assert.equal(emptyRes.error.code, 'MISSING_SCHEMA_VERSION');
    }

    const legacyRes = registry.validate('MediaAsset', LEGACY_UNVERSIONED_MEDIA_ASSET);
    assert.equal(legacyRes.ok, false);
    if (!legacyRes.ok) {
      assert.equal(legacyRes.error.code, 'MISSING_SCHEMA_VERSION');
    }

    const v2Res = registry.validate('MediaAsset', INCOMPATIBLE_VERSION_MEDIA_ASSET);
    assert.equal(v2Res.ok, false);
    if (!v2Res.ok) {
      assert.equal(v2Res.error.code, 'UNSUPPORTED_SCHEMA_VERSION');
      assert.equal(v2Res.error.schemaVersion, '2.0.0');
    }

    const extraRes = registry.validate('MediaAsset', INVALID_EXTRA_FIELD_MEDIA_ASSET);
    assert.equal(extraRes.ok, false);
    if (!extraRes.ok) {
      assert.equal(extraRes.error.code, 'SCHEMA_VALIDATION_FAILED');
    }
  });

  it('throws typed errors for unknown contracts or invalid registration versions', () => {
    const registry = new SchemaRegistry();
    assert.throws(() => registry.getSchema('MediaAsset'), {
      name: 'ContractValidationError',
      code: 'UNKNOWN_CONTRACT',
    });

    const defaultRegistry = createDefaultSchemaRegistry();
    assert.throws(
      () => defaultRegistry.register(defaultRegistry.getSchema('MediaAsset').schema, 'not-semver'),
      { name: 'ContractValidationError', code: 'UNSUPPORTED_SCHEMA_VERSION' },
    );
  });
});
