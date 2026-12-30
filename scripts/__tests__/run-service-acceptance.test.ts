import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseAcceptanceCliArgs, runServiceAcceptanceVerification } from '../run-service-acceptance.ts';

describe('scripts/run-service-acceptance', () => {
  it('parses CLI flags with deterministic defaults', () => {
    assert.deepEqual(parseAcceptanceCliArgs([]), {
      format: 'json',
      iterations: 40,
      concurrency: 5,
    });

    assert.deepEqual(
      parseAcceptanceCliArgs(['--format', 'csv', '--out', '/tmp/report.csv', '--iterations', '20', '--concurrency', '4']),
      {
        format: 'csv',
        outPath: '/tmp/report.csv',
        iterations: 20,
        concurrency: 4,
      },
    );
  });

  it('executes full local service-acceptance verification floor and passes latency budgets', async () => {
    const report = await runServiceAcceptanceVerification({
      format: 'json',
      iterations: 20,
      concurrency: 4,
    });

    assert.equal(report.passed, true);
    assert.equal(report.summary.failed, 0);
  });
});
