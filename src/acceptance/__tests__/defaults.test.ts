import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AcceptanceValidationError } from '../AcceptanceValidationError.ts';
import { DEFAULT_ACCEPTANCE_POLICY, resolveAcceptancePolicy } from '../defaults.ts';

describe('acceptance defaults & config precedence', () => {
  it('returns DEFAULT_ACCEPTANCE_POLICY when no env or overrides are provided', () => {
    const policy = resolveAcceptancePolicy();

    assert.deepEqual(policy, DEFAULT_ACCEPTANCE_POLICY);
    assert.equal(policy.minHandlerBranchCoveragePct, 90);
    assert.equal(policy.crudP95BudgetMs, 200);
    assert.equal(policy.entitlementP95BudgetMs, 80);
  });

  it('applies explicit precedence: defaults -> env -> explicit overrides', () => {
    const policy = resolveAcceptancePolicy(
      { crudP95BudgetMs: 150, enforceAlarmsAsCode: false },
      {
        ACCEPTANCE_SERVICE_NAME: 'billing-service',
        ACCEPTANCE_CRUD_P95_MS: '180',
        ACCEPTANCE_ENTITLEMENT_P95_MS: '60',
        ACCEPTANCE_MIN_BRANCH_COV: '95',
        ACCEPTANCE_ENFORCE_OPENAPI: 'false',
      },
    );

    assert.equal(policy.serviceName, 'billing-service');
    assert.equal(policy.crudP95BudgetMs, 150);
    assert.equal(policy.entitlementP95BudgetMs, 60);
    assert.equal(policy.minHandlerBranchCoveragePct, 95);
    assert.equal(policy.enforceAlarmsAsCode, false);
    assert.equal(policy.enforceOpenApiParity, false);
  });

  it('fails closed with AcceptanceValidationError on invalid env or out-of-range values', () => {
    assert.throws(
      () => resolveAcceptancePolicy({}, { ACCEPTANCE_CRUD_P95_MS: 'not-a-number' }),
      (err: unknown) => err instanceof AcceptanceValidationError && err.code === 'INVALID_ACCEPTANCE_CONFIG',
    );
    assert.throws(
      () => resolveAcceptancePolicy({}, { ACCEPTANCE_ENFORCE_ALARMS: 'maybe' }),
      (err: unknown) => err instanceof AcceptanceValidationError && err.code === 'INVALID_ACCEPTANCE_CONFIG',
    );
    assert.throws(
      () => resolveAcceptancePolicy({ serviceName: '   ' }),
      (err: unknown) => err instanceof AcceptanceValidationError && err.code === 'INVALID_ACCEPTANCE_CONFIG',
    );
    assert.throws(
      () => resolveAcceptancePolicy({ minHandlerBranchCoveragePct: 120 }),
      (err: unknown) => err instanceof AcceptanceValidationError && err.code === 'INVALID_ACCEPTANCE_CONFIG',
    );
    assert.throws(
      () => resolveAcceptancePolicy({ entitlementP95BudgetMs: 0 }),
      (err: unknown) => err instanceof AcceptanceValidationError && err.code === 'INVALID_ACCEPTANCE_CONFIG',
    );
  });
});
