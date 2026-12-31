import {
  INGEST_ACCEPTANCE_ERROR_CODES,
  isIngestAcceptanceReport,
  type IngestAcceptanceReport,
} from '#contracts/index';
import { IngestAcceptanceError } from './IngestAcceptanceError.ts';

/**
 * Validates that an IngestAcceptanceReport conforms to the required contract structure
 * and throws a typed IngestAcceptanceError on mismatch.
 */
export function validateIngestAcceptanceReportStructure(report: unknown): IngestAcceptanceReport {
  if (!isIngestAcceptanceReport(report)) {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID,
      message: 'IngestAcceptanceReport failed structural schema validation.',
      issues: [{ path: '$', message: 'Missing or invalid required report fields' }],
    });
  }
  return report;
}

/** Deterministic pretty-printed JSON serializer for IngestAcceptanceReport. */
export function serializeIngestAcceptanceReport(report: IngestAcceptanceReport): string {
  validateIngestAcceptanceReportStructure(report);
  return JSON.stringify(report, null, 2);
}

/** Deterministic CSV formatter summarizing golden comparison, idempotency, DLQ, and performance checks. */
export function formatIngestAcceptanceCsv(report: IngestAcceptanceReport): string {
  validateIngestAcceptanceReportStructure(report);
  const rows: string[] = ['category,check_id,passed,detail'];

  for (const diff of report.goldenComparison.diffs) {
    rows.push(
      `golden-${diff.artifactKind},${diff.artifactId},${String(diff.matched)},"${diff.detail.replaceAll('"', '""')}"`,
    );
  }

  rows.push(
    `idempotency,${report.idempotency.idempotencyKey},${String(report.idempotency.passed)},"${report.idempotency.detail.replaceAll('"', '""')}"`,
  );

  for (const dlq of report.dlqRecovery) {
    rows.push(
      `dlq-recovery,${dlq.stage},${String(dlq.recovered)},"${dlq.detail.replaceAll('"', '""')}"`,
    );
  }

  rows.push(
    `performance,${report.fixtureId},${String(report.performance.passed)},"${report.performance.detail.replaceAll('"', '""')}"`,
  );

  return rows.join('\n');
}
