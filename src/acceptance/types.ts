export const ACCEPTANCE_SCHEMA_VERSION = '1.0.0' as const;

export type AcceptanceErrorCode =
  | 'INVALID_ACCEPTANCE_CONFIG'
  | 'ACCEPTANCE_THRESHOLD_VIOLATED'
  | 'OPENAPI_CONTRACT_DRIFT'
  | 'IAM_POLICY_VIOLATION'
  | 'LOAD_BUDGET_EXCEEDED';

export type AcceptanceCheckCategory =
  | 'openapi-contract'
  | 'generated-client'
  | 'storage-integration'
  | 'handler-coverage'
  | 'alarms-as-code'
  | 'load-budget';

/** Verification floor thresholds and enforcement flags for a backend service. */
export interface AcceptancePolicyConfig {
  readonly schemaVersion: string;
  readonly serviceName: string;
  readonly minHandlerBranchCoveragePct: number;
  readonly crudP95BudgetMs: number;
  readonly entitlementP95BudgetMs: number;
  readonly targetRps: number;
  readonly maxErrorRatePct: number;
  readonly enforceAlarmsAsCode: boolean;
  readonly enforceOpenApiParity: boolean;
  readonly enforceLeastPrivilegeIam: boolean;
}

/** Outcome of an individual service-acceptance verification check. */
export interface AcceptanceCheckResult {
  readonly id: string;
  readonly category: AcceptanceCheckCategory;
  readonly passed: boolean;
  readonly measured: number | string;
  readonly threshold: number | string;
  readonly detail: string;
}

/** Aggregate pass/fail counts for an acceptance report. */
export interface AcceptanceSummary {
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
}

/** Deterministic, schema-versioned service acceptance report. */
export interface AcceptanceReport {
  readonly schemaVersion: string;
  readonly serviceName: string;
  readonly passed: boolean;
  readonly generatedAt: string;
  readonly policy: AcceptancePolicyConfig;
  readonly checks: ReadonlyArray<AcceptanceCheckResult>;
  readonly summary: AcceptanceSummary;
}

/** Measured latency distribution and error rate from a load probe. */
export interface LatencySummary {
  readonly operation: string;
  readonly sampleCount: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
  readonly rps: number;
  readonly errorCount: number;
  readonly errorRatePct: number;
}

/** Canonical HTTP method and OpenAPI path pair. */
export interface OpenApiOperationSpec {
  readonly method: string;
  readonly path: string;
}

/** Input contract for evaluating all six service-acceptance verification floor pillars. */
export interface ServiceAcceptanceEvaluationInput {
  readonly serviceName?: string;
  readonly policy?: Partial<AcceptancePolicyConfig>;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly openApiYaml?: string;
  readonly registeredRoutes?: ReadonlyArray<OpenApiOperationSpec>;
  readonly generatedClientOk?: boolean;
  readonly storageIntegrationOk?: boolean;
  readonly handlerBranchCoveragePct?: number;
  readonly alarmCount?: number;
  readonly iamWildcardViolations?: number;
  readonly crudLoad?: LatencySummary;
  readonly entitlementLoad?: LatencySummary;
  readonly generatedAt?: string;
}
