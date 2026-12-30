import { resolveAcceptancePolicy } from './defaults.ts';
import { verifyOpenApiContractFloor } from './openApiClientTemplate.ts';
import {
  ACCEPTANCE_SCHEMA_VERSION,
  type AcceptanceCheckResult,
  type AcceptancePolicyConfig,
  type AcceptanceReport,
  type LatencySummary,
  type ServiceAcceptanceEvaluationInput,
} from './types.ts';

function evaluateLoadCheck(
  id: string,
  summary: LatencySummary | undefined,
  budgetMs: number,
  maxErrorRatePct: number,
): AcceptanceCheckResult {
  if (!summary) {
    return {
      id,
      category: 'load-budget',
      passed: false,
      measured: 'missing',
      threshold: `p95 <= ${budgetMs}ms, err <= ${maxErrorRatePct}%`,
      detail: `Load probe "${id}" was not executed.`,
    };
  }

  const passed = summary.sampleCount > 0
    && summary.p95Ms <= budgetMs
    && summary.errorRatePct <= maxErrorRatePct;

  return {
    id,
    category: 'load-budget',
    passed,
    measured: `p95=${summary.p95Ms}ms, rps=${summary.rps}, err=${summary.errorRatePct}%`,
    threshold: `p95 <= ${budgetMs}ms, err <= ${maxErrorRatePct}%`,
    detail: passed
      ? `${summary.operation} met p95 latency and error-rate budgets.`
      : `${summary.operation} violated budget (p95=${summary.p95Ms}ms, err=${summary.errorRatePct}%).`,
  };
}

/**
 * Evaluates all six service-acceptance verification floor pillars deterministically.
 */
export function evaluateServiceAcceptance(input: ServiceAcceptanceEvaluationInput): AcceptanceReport {
  const policy: AcceptancePolicyConfig = resolveAcceptancePolicy(
    {
      ...input.policy,
      ...(input.serviceName !== undefined ? { serviceName: input.serviceName } : {}),
    },
    input.env,
  );

  const checks: AcceptanceCheckResult[] = [];

  if (policy.enforceOpenApiParity) {
    const parity = input.openApiYaml && input.registeredRoutes
      ? verifyOpenApiContractFloor(input.openApiYaml, input.registeredRoutes)
      : { passed: false, specCount: 0, registeredCount: 0, missingInSpec: ['openapi'], missingInRouter: [] };
    checks.push({
      id: '01-openapi-contract-parity',
      category: 'openapi-contract',
      passed: parity.passed,
      measured: `${parity.specCount} spec / ${parity.registeredCount} router`,
      threshold: '0 drift',
      detail: parity.passed
        ? 'OpenAPI 3.1 contract matches registered router routes.'
        : `Contract drift detected (missingInSpec=${parity.missingInSpec.length}, missingInRouter=${parity.missingInRouter.length}).`,
    });
  }

  checks.push({
    id: '02-generated-client-smoke',
    category: 'generated-client',
    passed: input.generatedClientOk === true,
    measured: input.generatedClientOk === true ? 'ok' : 'failed',
    threshold: 'ok',
    detail: input.generatedClientOk === true
      ? 'OpenAPI-first generated client passed health, JWKS, and acceptance floor checks.'
      : 'OpenAPI-first generated client smoke check failed or did not run.',
  });

  checks.push({
    id: '03-storage-integration',
    category: 'storage-integration',
    passed: input.storageIntegrationOk === true,
    measured: input.storageIntegrationOk === true ? 'ok' : 'failed',
    threshold: 'ok',
    detail: input.storageIntegrationOk === true
      ? 'DynamoDB/wire-protocol integration test passed.'
      : 'Storage integration test failed or did not run.',
  });

  const branchCov = input.handlerBranchCoveragePct ?? 0;
  checks.push({
    id: '04-handler-branch-coverage',
    category: 'handler-coverage',
    passed: branchCov >= policy.minHandlerBranchCoveragePct,
    measured: `${branchCov}%`,
    threshold: `>= ${policy.minHandlerBranchCoveragePct}%`,
    detail: branchCov >= policy.minHandlerBranchCoveragePct
      ? `Handler branch coverage ${branchCov}% meets >=${policy.minHandlerBranchCoveragePct}% floor.`
      : `Handler branch coverage ${branchCov}% is below ${policy.minHandlerBranchCoveragePct}% floor.`,
  });

  if (policy.enforceAlarmsAsCode) {
    const alarmCount = input.alarmCount ?? 0;
    const iamViolations = policy.enforceLeastPrivilegeIam ? (input.iamWildcardViolations ?? 0) : 0;
    const alarmsOk = alarmCount >= 4 && iamViolations === 0;

    checks.push({
      id: '05-alarms-as-code-and-iam',
      category: 'alarms-as-code',
      passed: alarmsOk,
      measured: `alarms=${alarmCount}, iamWildcards=${iamViolations}`,
      threshold: 'alarms >= 4, iamWildcards == 0',
      detail: alarmsOk
        ? 'CDK stack synthesizes CloudWatch alarms-as-code with zero wildcard IAM.'
        : `Alarms/IAM floor failed (alarms=${alarmCount}, iamWildcards=${iamViolations}).`,
    });
  }

  checks.push(evaluateLoadCheck('06-load-crud-p95', input.crudLoad, policy.crudP95BudgetMs, policy.maxErrorRatePct));
  checks.push(evaluateLoadCheck('07-load-entitlement-p95', input.entitlementLoad, policy.entitlementP95BudgetMs, policy.maxErrorRatePct));

  const sortedChecks = [...checks].sort((a, b) => a.id.localeCompare(b.id));
  const passedCount = sortedChecks.filter((c) => c.passed).length;

  return {
    schemaVersion: ACCEPTANCE_SCHEMA_VERSION,
    serviceName: policy.serviceName,
    passed: passedCount === sortedChecks.length,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    policy,
    checks: sortedChecks,
    summary: {
      total: sortedChecks.length,
      passed: passedCount,
      failed: sortedChecks.length - passedCount,
    },
  };
}
