export {
  runIngestLocalAcceptance,
  type RunIngestLocalAcceptanceOptions,
} from './acceptanceRunner.ts';
export {
  DEFAULT_1080P_CORPUS_SPEC,
  generateCorpusFixture,
} from './corpusGenerator.ts';
export {
  DEFAULT_INGEST_ACCEPTANCE_CONFIG,
  resolveIngestAcceptanceConfig,
} from './defaults.ts';
export {
  compareGoldenArtifacts,
  type ActualPackagedArtifacts,
  type ExpectedGoldenArtifacts,
} from './goldenComparator.ts';
export {
  INGEST_ACCEPTANCE_ERROR_REGISTRY,
  IngestAcceptanceError,
  type IngestAcceptanceErrorOptions,
  type IngestAcceptanceValidationIssue,
} from './IngestAcceptanceError.ts';
export {
  INGEST_PIPELINE_STAGES,
  LocalIngestionPipeline,
  type DlqMessageRecord,
  type PipelineSubmissionResult,
} from './localPipelineSimulator.ts';
export {
  formatIngestAcceptanceCsv,
  serializeIngestAcceptanceReport,
  validateIngestAcceptanceReportStructure,
} from './schema.ts';
