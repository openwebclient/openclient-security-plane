import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AcceptanceValidationError } from '../AcceptanceValidationError.ts';
import { DEFAULT_ACCEPTANCE_POLICY } from '../defaults.ts';
import {
  ACCEPTANCE_REPORT_SCHEMA,
  formatAcceptanceCsv,
  serializeAcceptanceReport,
  validateAcceptanceReportStructure,
} from '../schema.ts';
import type { AcceptanceReport } from '../types.ts';

const SAMPLE_REPORT: AcceptanceReport = {
  schemaVersion: '1.0.0',
  serviceName: 'openclient-security-plane',
  passed: true,
  generatedAt: '2026-12-30T00:00:00.000Z',
  policy: DEFAULT_ACCEPTANCE_POLICY,
  checks: [
    {
      id: '02-b',
      category: 'generated-client',
      passed: true,
      measured: 'ok',
      threshold: 'ok',
      detail: 'Client OK',
    },
    {
      id: '01-a',
      category: 'openapi-contract',
      passed: true,
      measured: '44/44',
      threshold: '0 drift',
      detail: 'OpenAPI, parity OK',
    },
  ],
  summary: { total: 2, passed: 2, failed: 0 },
};

describe('acceptance schema & deterministic serialization', () => {
  it('exposes Draft 2020-12 JSON Schema and validates valid/invalid reports', () => {
    assert.equal(ACCEPTANCE_REPORT_SCHEMA.$schema, 'https://json-schema.org/draft/2020-12/schema');
    assert.deepEqual(validateAcceptanceReportStructure(SAMPLE_REPORT), { valid: true, issues: [] });
    assert.equal(validateAcceptanceReportStructure(null).valid, false);
    assert.equal(validateAcceptanceReportStructure({ schemaVersion: '0.0.1' }).valid, false);
  });

  it('serializes reports deterministically and rejects malformed reports', () => {
    const first = serializeAcceptanceReport(SAMPLE_REPORT);
    const second = serializeAcceptanceReport(SAMPLE_REPORT);

    assert.equal(first, second);
    assert.ok(first.includes('"schemaVersion": "1.0.0"'));

    assert.throws(
      () => serializeAcceptanceReport({ ...SAMPLE_REPORT, schemaVersion: '9.9.9' }),
      (err: unknown) => err instanceof AcceptanceValidationError && err.code === 'INVALID_ACCEPTANCE_CONFIG',
    );
  });

  it('formats sorted CSV rows with RFC 4180 comma escaping', () => {
    const csv = formatAcceptanceCsv(SAMPLE_REPORT);
    const lines = csv.split('\n');

    assert.equal(lines.length, 3);
    assert.ok(lines[1]?.includes('01-a,openapi-contract,true,44/44,0 drift,"OpenAPI, parity OK"'));
    assert.ok(lines[2]?.includes('02-b,generated-client,true,ok,ok,Client OK'));
  });
});
