import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ACCEPTANCE_ERROR_REGISTRY,
  AcceptanceValidationError,
} from '../AcceptanceValidationError.ts';
import { ACCEPTANCE_ERROR_CODES, isAcceptanceErrorCode } from '../types.ts';

describe('AcceptanceValidationError', () => {
  it('captures typed code, message, and optional validation issues', () => {
    const err = new AcceptanceValidationError({
      code: 'LOAD_BUDGET_EXCEEDED',
      message: 'Entitlement p95 exceeded 80ms budget.',
      issues: [{ path: '$.entitlementLoad.p95Ms', message: '95ms > 80ms' }],
    });

    assert.equal(err.name, 'AcceptanceValidationError');
    assert.equal(err.code, 'LOAD_BUDGET_EXCEEDED');
    assert.equal(err.message, 'Entitlement p95 exceeded 80ms budget.');
    assert.deepEqual(err.issues, [{ path: '$.entitlementLoad.p95Ms', message: '95ms > 80ms' }]);
    assert.ok(err instanceof Error);
  });

  it('defaults issues to an empty array when omitted', () => {
    const err = new AcceptanceValidationError({
      code: 'INVALID_ACCEPTANCE_CONFIG',
      message: 'Bad config',
    });

    assert.deepEqual(err.issues, []);
    assert.equal(err.statusCode, 400);
  });

  it('couples every ACCEPTANCE_ERROR_CODES entry in ACCEPTANCE_ERROR_REGISTRY and validates guard', () => {
    for (const code of Object.values(ACCEPTANCE_ERROR_CODES)) {
      assert.equal(isAcceptanceErrorCode(code), true);
      const descriptor = ACCEPTANCE_ERROR_REGISTRY[code];
      const err = new AcceptanceValidationError({ code });
      assert.equal(err.statusCode, descriptor.httpStatus);
      assert.equal(err.message, descriptor.defaultMessage);
    }
    assert.equal(isAcceptanceErrorCode('UNKNOWN_CODE'), false);
    assert.equal(isAcceptanceErrorCode(42), false);
  });
});
