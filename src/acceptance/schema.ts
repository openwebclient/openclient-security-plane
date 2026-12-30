import { canonicalizeJsonValue, isPlainRecord } from '#contracts/index';
import { AcceptanceValidationError } from './AcceptanceValidationError.ts';
import {
  ACCEPTANCE_SCHEMA_VERSION,
  type AcceptanceReport,
} from './types.ts';

/**
 * JSON Schema (Draft 2020-12) for serialized `AcceptanceReport` artifacts.
 */
export const ACCEPTANCE_REPORT_SCHEMA = Object.freeze({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://openclient.local/schemas/service-acceptance-report.v1.json',
  title: 'ServiceAcceptanceReport',
  type: 'object',
  additionalProperties: false,
  required: ['schemaVersion', 'serviceName', 'passed', 'generatedAt', 'policy', 'checks', 'summary'],
  properties: {
    schemaVersion: { type: 'string', const: ACCEPTANCE_SCHEMA_VERSION },
    serviceName: { type: 'string', minLength: 1 },
    passed: { type: 'boolean' },
    generatedAt: { type: 'string', minLength: 1 },
    policy: { type: 'object' },
    checks: { type: 'array' },
    summary: { type: 'object' },
  },
});

/**
 * Validates that an unknown value conforms to the `AcceptanceReport` contract.
 */
export function validateAcceptanceReportStructure(input: unknown): { valid: boolean; issues: string[] } {
  if (!isPlainRecord(input)) {
    return { valid: false, issues: ['Acceptance report must be a plain JSON object.'] };
  }

  const issues: string[] = [];
  if (input['schemaVersion'] !== ACCEPTANCE_SCHEMA_VERSION) {
    issues.push(`Unsupported schemaVersion "${String(input['schemaVersion'])}". Expected "${ACCEPTANCE_SCHEMA_VERSION}".`);
  }

  if (typeof input['serviceName'] !== 'string' || !input['serviceName'].trim()) {
    issues.push('Field "serviceName" must be a non-empty string.');
  }
  if (typeof input['passed'] !== 'boolean') {
    issues.push('Field "passed" must be a boolean.');
  }

  if (typeof input['generatedAt'] !== 'string' || !input['generatedAt'].trim()) {
    issues.push('Field "generatedAt" must be a non-empty string.');
  }
  if (!isPlainRecord(input['policy'])) {
    issues.push('Field "policy" must be an object.');
  }

  if (!Array.isArray(input['checks'])) {
    issues.push('Field "checks" must be an array.');
  }
  if (!isPlainRecord(input['summary'])) {
    issues.push('Field "summary" must be an object.');
  }

  return { valid: issues.length === 0, issues };
}

/**
 * Serializes a validated `AcceptanceReport` to deterministic canonical JSON.
 */
export function serializeAcceptanceReport(report: AcceptanceReport): string {
  const check = validateAcceptanceReportStructure(report);
  if (!check.valid) {
    throw new AcceptanceValidationError({
      code: 'INVALID_ACCEPTANCE_CONFIG',
      message: check.issues.join(' '),
      issues: check.issues.map((msg) => ({ path: '$', message: msg })),
    });
  }

  return JSON.stringify(canonicalizeJsonValue(report), null, 2);
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replaceAll('"', '""')}"`;
  }

  return str;
}

/**
 * Formats an `AcceptanceReport` as deterministic, sorted CSV rows.
 */
export function formatAcceptanceCsv(report: AcceptanceReport): string {
  const header = 'schemaVersion,serviceName,id,category,passed,measured,threshold,detail';
  const sortedChecks = [...report.checks].sort((a, b) => a.id.localeCompare(b.id));
  const rows = sortedChecks.map((check) => [
    escapeCsvCell(report.schemaVersion),
    escapeCsvCell(report.serviceName),
    escapeCsvCell(check.id),
    escapeCsvCell(check.category),
    escapeCsvCell(check.passed),
    escapeCsvCell(check.measured),
    escapeCsvCell(check.threshold),
    escapeCsvCell(check.detail),
  ].join(','));

  return [header, ...rows].join('\n');
}
