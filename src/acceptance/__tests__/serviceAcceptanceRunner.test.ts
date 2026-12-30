import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateServiceAcceptance } from '../serviceAcceptanceRunner.ts';
import type { LatencySummary } from '../types.ts';

const SAMPLE_YAML = `
openapi: 3.1.0
paths:
  /healthz:
    get:
      summary: Health
`;

const GOOD_CRUD: LatencySummary = {
  operation: 'CRUD',
  sampleCount: 40,
  p50Ms: 5,
  p95Ms: 18,
  p99Ms: 25,
  rps: 500,
  errorCount: 0,
  errorRatePct: 0,
};

const GOOD_ENTITLEMENT: LatencySummary = {
  operation: 'Entitlement',
  sampleCount: 40,
  p50Ms: 3,
  p95Ms: 12,
  p99Ms: 16,
  rps: 800,
  errorCount: 0,
  errorRatePct: 0,
};

describe('serviceAcceptanceRunner', () => {
  it('passes when all six verification floor pillars meet thresholds', () => {
    const report = evaluateServiceAcceptance({
      openApiYaml: SAMPLE_YAML,
      registeredRoutes: [{ method: 'GET', path: '/healthz' }],
      generatedClientOk: true,
      storageIntegrationOk: true,
      handlerBranchCoveragePct: 92,
      alarmCount: 6,
      iamWildcardViolations: 0,
      crudLoad: GOOD_CRUD,
      entitlementLoad: GOOD_ENTITLEMENT,
      generatedAt: '2026-12-30T00:00:00.000Z',
    });

    assert.equal(report.passed, true);
    assert.equal(report.summary.total, 7);
    assert.equal(report.summary.failed, 0);
  });

  it('fails closed when branch coverage, alarms, IAM, or p95 budgets are violated', () => {
    const report = evaluateServiceAcceptance({
      openApiYaml: SAMPLE_YAML,
      registeredRoutes: [],
      generatedClientOk: false,
      storageIntegrationOk: false,
      handlerBranchCoveragePct: 84,
      alarmCount: 1,
      iamWildcardViolations: 2,
      crudLoad: { ...GOOD_CRUD, p95Ms: 250 },
      generatedAt: '2026-12-30T00:00:00.000Z',
    });

    assert.equal(report.passed, false);
    assert.equal(report.summary.failed, 7);
  });
});
