import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BEX_ERROR_CODES,
  BEX_ERROR_CODE_LIST,
  BEX_ERROR_REGISTRY,
  BEX_GATE_ACTIONS,
  isBexErrorCode,
  isBexGateAction,
} from '#contracts/index';
import { BEX_CODES } from '#src/constants/security';
import { BusinessRestrictionError } from '#src/errors/BusinessRestrictionError';

describe('Wave-0 BEX_ERROR_CODES contract & total registry', () => {
  it('anchors frozen BEX_ERROR_CODES and BEX_CODES to the exact same canonical object', () => {
    assert.strictEqual(BEX_CODES, BEX_ERROR_CODES);
    assert.ok(Object.isFrozen(BEX_ERROR_CODES));
    assert.ok(Object.isFrozen(BEX_ERROR_CODE_LIST));
    assert.ok(Object.isFrozen(BEX_ERROR_REGISTRY));
    assert.equal(BEX_ERROR_CODE_LIST.length, 5);
  });

  it('maintains exhaustive BEX_ERROR_REGISTRY metadata for every BexErrorCode', () => {
    const registryKeys = Object.keys(BEX_ERROR_REGISTRY).sort();
    const expectedCodes = [...BEX_ERROR_CODE_LIST].sort();
    assert.deepEqual(registryKeys, expectedCodes);

    for (const code of BEX_ERROR_CODE_LIST) {
      const entry = BEX_ERROR_REGISTRY[code];
      assert.equal(entry.code, code);
      assert.ok(entry.httpStatus === 403 || entry.httpStatus === 429);
      assert.ok(entry.title.length > 0);
      assert.ok(entry.defaultMessage.length > 0);
      assert.ok(entry.ctaAction.length > 0);
      assert.ok(entry.ctaLabel.length > 0);
      assert.equal(isBexErrorCode(code), true);
    }

    assert.equal(BEX_ERROR_REGISTRY[BEX_ERROR_CODES.STREAM_LIMIT_REACHED].httpStatus, 429);
    assert.equal(BEX_ERROR_REGISTRY[BEX_ERROR_CODES.MATURED_CONTENT].pinLength, 4);
  });

  it('rejects non-canonical values in isBexErrorCode and defaults BusinessRestrictionError status', () => {
    assert.equal(isBexErrorCode('BEX-UNKNOWN'), false);
    assert.equal(isBexErrorCode(null), false);
    assert.equal(isBexErrorCode(403), false);

    const limitErr = new BusinessRestrictionError(BEX_ERROR_CODES.STREAM_LIMIT_REACHED, 'Too many streams');
    assert.equal(limitErr.statusCode, 429);
    assert.equal(limitErr.errorCode, BEX_ERROR_CODES.STREAM_LIMIT_REACHED);

    const deviceErr = new BusinessRestrictionError(BEX_ERROR_CODES.DEVICE_NOT_ENTITLED, 'Device blocked');
    assert.equal(deviceErr.statusCode, 403);
    assert.equal(deviceErr.errorCode, BEX_ERROR_CODES.DEVICE_NOT_ENTITLED);
  });

  it('freezes BEX_GATE_ACTIONS and validates values via isBexGateAction', () => {
    assert.equal(Object.isFrozen(BEX_GATE_ACTIONS), true);
    for (const action of Object.values(BEX_GATE_ACTIONS)) {
      assert.equal(isBexGateAction(action), true);
    }
    assert.equal(isBexGateAction('unknown-action'), false);
    assert.equal(isBexGateAction(null), false);
    assert.equal(isBexGateAction(42), false);
  });
});
