import {
  INGEST_ACCEPTANCE_ERROR_CODES,
  type CorpusFixtureSpec,
} from '#contracts/index';
import { IngestAcceptanceError } from './IngestAcceptanceError.ts';

/** Reference 10-minute 1080p corpus fixture specification for acceptance testing. */
export const DEFAULT_1080P_CORPUS_SPEC: Readonly<CorpusFixtureSpec> = /*#__PURE__*/ Object.freeze({
  fixtureId: 'fixture-1080p-10min',
  tenantId: 'tenant-local-acceptance',
  title: 'Reference 10-Minute 1080p Acceptance Asset',
  durationMs: 600_000,
  width: 1920,
  height: 1080,
  frameRate: 24,
  audioChannels: 2,
  subtitleLanguages: ['en', 'es'],
  packagingFormat: 'hls',
  rungs: [
    {
      renditionId: '1080p-h264',
      videoCodec: 'avc1.640028',
      audioCodec: 'mp4a.40.2',
      width: 1920,
      height: 1080,
      videoBitrateKbps: 5000,
      audioBitrateKbps: 128,
    },
    {
      renditionId: '720p-h264',
      videoCodec: 'avc1.4d401f',
      audioCodec: 'mp4a.40.2',
      width: 1280,
      height: 720,
      videoBitrateKbps: 2800,
      audioBitrateKbps: 128,
    },
    {
      renditionId: '480p-h264',
      videoCodec: 'avc1.4d401e',
      audioCodec: 'mp4a.40.2',
      width: 854,
      height: 480,
      videoBitrateKbps: 1400,
      audioBitrateKbps: 96,
    },
  ],
} as const);

/** Validates a corpus fixture specification before generating golden artifacts. */
export function validateCorpusSpec(spec: CorpusFixtureSpec): void {
  if (!spec.fixtureId.trim()) {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID,
      message: 'CorpusFixtureSpec "fixtureId" must be a non-empty string.',
      issues: [{ path: 'fixtureId', message: 'Must not be empty' }],
    });
  }

  if (!spec.tenantId.trim()) {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID,
      message: 'CorpusFixtureSpec "tenantId" must be a non-empty string.',
      issues: [{ path: 'tenantId', message: 'Must not be empty' }],
    });
  }

  if (!Number.isInteger(spec.durationMs) || spec.durationMs <= 0) {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID,
      message: 'CorpusFixtureSpec "durationMs" must be a positive integer.',
      issues: [{ path: 'durationMs', message: 'Must be an integer > 0' }],
    });
  }

  if (spec.rungs.length === 0) {
    throw new IngestAcceptanceError({
      code: INGEST_ACCEPTANCE_ERROR_CODES.CORPUS_FIXTURE_INVALID,
      message: 'CorpusFixtureSpec "rungs" must contain at least one rendition.',
      issues: [{ path: 'rungs', message: 'Must not be empty' }],
    });
  }
}
