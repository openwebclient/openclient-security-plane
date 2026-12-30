import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AcceptanceValidationError } from '../AcceptanceValidationError.ts';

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
  });
});
