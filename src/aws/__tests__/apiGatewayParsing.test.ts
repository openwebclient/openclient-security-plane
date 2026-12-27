import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isPlainJsonObject,
  MAX_HTTP_BODY_BYTES,
  normalizeApiGatewayHeaders,
  parseApiGatewayBody,
  PAYLOAD_TOO_LARGE_CODE,
} from '../apiGatewayParsing.ts';

describe('apiGatewayParsing', () => {
  describe('isPlainJsonObject', () => {
    it('should return true only for non-null plain objects', () => {
      assert.equal(isPlainJsonObject({ ok: true }), true);
      assert.equal(isPlainJsonObject(null), false);
      assert.equal(isPlainJsonObject([]), false);
      assert.equal(isPlainJsonObject('text'), false);
    });
  });

  describe('normalizeApiGatewayHeaders', () => {
    it('should lowercase all incoming header keys and handle undefined maps', () => {
      assert.deepEqual(normalizeApiGatewayHeaders(undefined), {});
      assert.deepEqual(normalizeApiGatewayHeaders({ 'Content-Type': 'application/json', Authorization: 'Bearer x' }), {
        'content-type': 'application/json',
        authorization: 'Bearer x',
      });
    });
  });

  describe('parseApiGatewayBody', () => {
    it('should return null for empty or whitespace payloads and decode base64 JSON objects', () => {
      assert.equal(parseApiGatewayBody(null), null);
      assert.equal(parseApiGatewayBody('   \n '), null);
      assert.equal(parseApiGatewayBody('"not-an-object"'), null);

      const encoded = Buffer.from(JSON.stringify({ deviceId: 'tv-1' }), 'utf8').toString('base64');
      assert.deepEqual(parseApiGatewayBody(encoded, true), { deviceId: 'tv-1' });
    });

    it('should throw PAYLOAD_TOO_LARGE when decoded payload exceeds 64KB', () => {
      const oversized = JSON.stringify({ pad: 'a'.repeat(MAX_HTTP_BODY_BYTES) });
      assert.throws(
        () => parseApiGatewayBody(oversized),
        (err: unknown) => err instanceof RangeError && err.name === PAYLOAD_TOO_LARGE_CODE,
      );
    });
  });
});
