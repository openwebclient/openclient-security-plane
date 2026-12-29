import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { VALID_MEDIA_ASSET } from '../../__fixtures__/index.ts';
import { canonicalizeJsonValue, deserializeContract, serializeContract } from '../deterministicJson.ts';
import { createDefaultSchemaRegistry } from '../SchemaRegistry.ts';

describe('deterministicJson', () => {
  it('produces identical canonical JSON regardless of input key insertion order', () => {
    const registry = createDefaultSchemaRegistry();
    const reordered = {
      createdAt: VALID_MEDIA_ASSET.createdAt,
      ...(VALID_MEDIA_ASSET.tags !== undefined ? { tags: VALID_MEDIA_ASSET.tags } : {}),
      checksumSha256: VALID_MEDIA_ASSET.checksumSha256,
      fileSizeBytes: VALID_MEDIA_ASSET.fileSizeBytes,
      contentType: VALID_MEDIA_ASSET.contentType,
      sourceUri: VALID_MEDIA_ASSET.sourceUri,
      tenantId: VALID_MEDIA_ASSET.tenantId,
      assetId: VALID_MEDIA_ASSET.assetId,
      schemaVersion: VALID_MEDIA_ASSET.schemaVersion,
      ...(VALID_MEDIA_ASSET.title !== undefined ? { title: VALID_MEDIA_ASSET.title } : {}),
    };

    const jsonA = serializeContract(registry, 'MediaAsset', VALID_MEDIA_ASSET);
    const jsonB = serializeContract(registry, 'MediaAsset', reordered);
    assert.equal(jsonA, jsonB);

    const roundTripped = deserializeContract(registry, 'MediaAsset', jsonA);
    assert.deepEqual(roundTripped, VALID_MEDIA_ASSET);
  });

  it('omits undefined properties during canonicalization', () => {
    const canonical = canonicalizeJsonValue({ b: 2, a: undefined, c: { y: 1, x: 2 } });
    assert.equal(JSON.stringify(canonical), '{"b":2,"c":{"x":2,"y":1}}');
  });

  it('rejects empty or malformed JSON with MALFORMED_JSON', () => {
    const registry = createDefaultSchemaRegistry();
    assert.throws(
      () => deserializeContract(registry, 'MediaAsset', '   '),
      { name: 'ContractValidationError', code: 'MALFORMED_JSON' },
    );
    assert.throws(
      () => deserializeContract(registry, 'MediaAsset', '{bad json'),
      { name: 'ContractValidationError', code: 'MALFORMED_JSON' },
    );
  });
});
