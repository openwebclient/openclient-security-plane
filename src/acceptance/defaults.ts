import { AcceptanceValidationError } from './AcceptanceValidationError.ts';
import { ACCEPTANCE_SCHEMA_VERSION, type AcceptancePolicyConfig } from './types.ts';

/**
 * Default verification floor for backend services (issue #50):
 * >=90% handler branch coverage, <200ms p95 CRUD, <80ms p95 entitlement,
 * OpenAPI parity, alarms-as-code, and zero-wildcard IAM.
 */
export const DEFAULT_ACCEPTANCE_POLICY: Readonly<AcceptancePolicyConfig> = Object.freeze({
  schemaVersion: ACCEPTANCE_SCHEMA_VERSION,
  serviceName: 'openclient-security-plane',
  minHandlerBranchCoveragePct: 90,
  crudP95BudgetMs: 200,
  entitlementP95BudgetMs: 80,
  targetRps: 25,
  maxErrorRatePct: 0,
  enforceAlarmsAsCode: true,
  enforceOpenApiParity: true,
  enforceLeastPrivilegeIam: true,
});

function parseEnvNumber(raw: string | undefined, key: string): number | undefined {
  if (raw === undefined || raw.trim() === '') return undefined;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new AcceptanceValidationError({
      code: 'INVALID_ACCEPTANCE_CONFIG',
      message: `Invalid numeric environment variable ${key}: "${raw}".`,
      issues: [{ path: key, message: 'Must be a finite number' }],
    });
  }

  return parsed;
}

function parseEnvBool(raw: string | undefined, key: string): boolean | undefined {
  if (raw === undefined || raw.trim() === '') return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  throw new AcceptanceValidationError({
    code: 'INVALID_ACCEPTANCE_CONFIG',
    message: `Invalid boolean environment variable ${key}: "${raw}".`,
    issues: [{ path: key, message: 'Must be "true" or "false"' }],
  });
}

function assertPositive(value: number, field: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new AcceptanceValidationError({
      code: 'INVALID_ACCEPTANCE_CONFIG',
      message: `Acceptance policy "${field}" must be a positive number (received ${String(value)}).`,
      issues: [{ path: field, message: 'Must be > 0' }],
    });
  }
}

function assertPctRange(value: number, field: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new AcceptanceValidationError({
      code: 'INVALID_ACCEPTANCE_CONFIG',
      message: `Acceptance policy "${field}" must be between 0 and 100 (received ${String(value)}).`,
      issues: [{ path: field, message: 'Must be within [0, 100]' }],
    });
  }
}

/**
 * Resolves acceptance policy with explicit precedence:
 * `DEFAULT_ACCEPTANCE_POLICY` -> allowlisted `ACCEPTANCE_*` env -> explicit overrides.
 */
export function resolveAcceptancePolicy(
  overrides: Partial<AcceptancePolicyConfig> = {},
  env: Readonly<Record<string, string | undefined>> = {},
): AcceptancePolicyConfig {
  const serviceName = (
    overrides.serviceName
    ?? env['ACCEPTANCE_SERVICE_NAME']
    ?? DEFAULT_ACCEPTANCE_POLICY.serviceName
  ).trim();
  if (!serviceName) {
    throw new AcceptanceValidationError({
      code: 'INVALID_ACCEPTANCE_CONFIG',
      message: 'Acceptance policy "serviceName" must be a non-empty string.',
      issues: [{ path: 'serviceName', message: 'Must not be empty' }],
    });
  }

  const resolved: AcceptancePolicyConfig = {
    schemaVersion: overrides.schemaVersion ?? DEFAULT_ACCEPTANCE_POLICY.schemaVersion,
    serviceName,
    minHandlerBranchCoveragePct:
      overrides.minHandlerBranchCoveragePct
      ?? parseEnvNumber(env['ACCEPTANCE_MIN_BRANCH_COV'], 'ACCEPTANCE_MIN_BRANCH_COV')
      ?? DEFAULT_ACCEPTANCE_POLICY.minHandlerBranchCoveragePct,
    crudP95BudgetMs:
      overrides.crudP95BudgetMs
      ?? parseEnvNumber(env['ACCEPTANCE_CRUD_P95_MS'], 'ACCEPTANCE_CRUD_P95_MS')
      ?? DEFAULT_ACCEPTANCE_POLICY.crudP95BudgetMs,
    entitlementP95BudgetMs:
      overrides.entitlementP95BudgetMs
      ?? parseEnvNumber(env['ACCEPTANCE_ENTITLEMENT_P95_MS'], 'ACCEPTANCE_ENTITLEMENT_P95_MS')
      ?? DEFAULT_ACCEPTANCE_POLICY.entitlementP95BudgetMs,
    targetRps:
      overrides.targetRps
      ?? parseEnvNumber(env['ACCEPTANCE_TARGET_RPS'], 'ACCEPTANCE_TARGET_RPS')
      ?? DEFAULT_ACCEPTANCE_POLICY.targetRps,
    maxErrorRatePct:
      overrides.maxErrorRatePct
      ?? parseEnvNumber(env['ACCEPTANCE_MAX_ERROR_RATE_PCT'], 'ACCEPTANCE_MAX_ERROR_RATE_PCT')
      ?? DEFAULT_ACCEPTANCE_POLICY.maxErrorRatePct,
    enforceAlarmsAsCode:
      overrides.enforceAlarmsAsCode
      ?? parseEnvBool(env['ACCEPTANCE_ENFORCE_ALARMS'], 'ACCEPTANCE_ENFORCE_ALARMS')
      ?? DEFAULT_ACCEPTANCE_POLICY.enforceAlarmsAsCode,
    enforceOpenApiParity:
      overrides.enforceOpenApiParity
      ?? parseEnvBool(env['ACCEPTANCE_ENFORCE_OPENAPI'], 'ACCEPTANCE_ENFORCE_OPENAPI')
      ?? DEFAULT_ACCEPTANCE_POLICY.enforceOpenApiParity,
    enforceLeastPrivilegeIam:
      overrides.enforceLeastPrivilegeIam
      ?? parseEnvBool(env['ACCEPTANCE_ENFORCE_IAM'], 'ACCEPTANCE_ENFORCE_IAM')
      ?? DEFAULT_ACCEPTANCE_POLICY.enforceLeastPrivilegeIam,
  };

  assertPctRange(resolved.minHandlerBranchCoveragePct, 'minHandlerBranchCoveragePct');
  assertPctRange(resolved.maxErrorRatePct, 'maxErrorRatePct');
  assertPositive(resolved.crudP95BudgetMs, 'crudP95BudgetMs');
  assertPositive(resolved.entitlementP95BudgetMs, 'entitlementP95BudgetMs');
  assertPositive(resolved.targetRps, 'targetRps');

  return resolved;
}
