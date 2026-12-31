import {
  INGEST_PROBE_DECISIONS,
  INGEST_PROBE_ERROR_CODES,
  type FfprobeRawFormat,
  type FfprobeRawOutput,
  type FfprobeRawStream,
  type IngestProbeDecision,
  type IngestProbeErrorCode,
  type IngestProbeLoudnessInfo,
  type IngestProbeRecord,
  type IngestProbeValidateInput,
} from './ingestProbe.ts';

const PROBE_ERROR_CODE_SET: ReadonlySet<string> = new Set(Object.values(INGEST_PROBE_ERROR_CODES));
const PROBE_DECISION_SET: ReadonlySet<string> = new Set(Object.values(INGEST_PROBE_DECISIONS));

const isRecord = (value: unknown): value is object =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

/** Runtime type guard for `IngestProbeErrorCode`. */
export const isIngestProbeErrorCode = (value: unknown): value is IngestProbeErrorCode =>
  typeof value === 'string' && PROBE_ERROR_CODE_SET.has(value);

/** Runtime type guard for `IngestProbeDecision`. */
export const isIngestProbeDecision = (value: unknown): value is IngestProbeDecision =>
  typeof value === 'string' && PROBE_DECISION_SET.has(value);

/** Runtime type guard for `FfprobeRawFormat`. */
export const isFfprobeRawFormat = (value: unknown): value is FfprobeRawFormat => {
  if (!isRecord(value)) return false;

  return isNonEmptyString(Reflect.get(value, 'format_name'));
};

/** Runtime type guard for `FfprobeRawStream`. */
export const isFfprobeRawStream = (value: unknown): value is FfprobeRawStream => {
  if (!isRecord(value)) return false;

  const index = Reflect.get(value, 'index');
  return (
    typeof index === 'number' &&
    Number.isInteger(index) &&
    index >= 0 &&
    isNonEmptyString(Reflect.get(value, 'codec_type')) &&
    isNonEmptyString(Reflect.get(value, 'codec_name'))
  );
};

/** Runtime type guard for `FfprobeRawOutput`. */
export const isFfprobeRawOutput = (value: unknown): value is FfprobeRawOutput => {
  if (!isRecord(value)) return false;

  const format = Reflect.get(value, 'format');
  const streams = Reflect.get(value, 'streams');

  return (
    isFfprobeRawFormat(format) &&
    Array.isArray(streams) &&
    streams.every((stream) => isFfprobeRawStream(stream))
  );
};

/** Runtime type guard for `IngestProbeLoudnessInfo`. */
export const isIngestProbeLoudnessInfo = (value: unknown): value is IngestProbeLoudnessInfo => {
  if (!isRecord(value)) return false;

  const integratedLufs = Reflect.get(value, 'integratedLufs');
  const truePeak = Reflect.get(value, 'truePeakDbtp');
  const range = Reflect.get(value, 'loudnessRangeLu');

  return (
    typeof integratedLufs === 'number' &&
    Number.isFinite(integratedLufs) &&
    (truePeak === undefined || (typeof truePeak === 'number' && Number.isFinite(truePeak))) &&
    (range === undefined || (typeof range === 'number' && Number.isFinite(range) && range >= 0))
  );
};

/** Runtime type guard verifying structural shape of `IngestProbeValidateInput`. */
export const isIngestProbeValidateInput = (value: unknown): value is IngestProbeValidateInput => {
  if (!isRecord(value)) return false;

  const loudness = Reflect.get(value, 'loudness');
  const policy = Reflect.get(value, 'policy');
  const correlationId = Reflect.get(value, 'correlationId');

  return (
    isNonEmptyString(Reflect.get(value, 'tenantId')) &&
    isNonEmptyString(Reflect.get(value, 'assetId')) &&
    isFfprobeRawOutput(Reflect.get(value, 'ffprobeOutput')) &&
    (loudness === undefined || isIngestProbeLoudnessInfo(loudness)) &&
    (policy === undefined || isRecord(policy)) &&
    (correlationId === undefined || isNonEmptyString(correlationId))
  );
};

/** Runtime type guard verifying structural shape of `IngestProbeRecord`. */
export const isIngestProbeRecord = (value: unknown): value is IngestProbeRecord => {
  if (!isRecord(value)) return false;

  const violations = Reflect.get(value, 'violations');
  return (
    isNonEmptyString(Reflect.get(value, 'schemaVersion')) &&
    isNonEmptyString(Reflect.get(value, 'probeId')) &&
    isNonEmptyString(Reflect.get(value, 'assetId')) &&
    isNonEmptyString(Reflect.get(value, 'tenantId')) &&
    isIngestProbeDecision(Reflect.get(value, 'decision')) &&
    isRecord(Reflect.get(value, 'probeResult')) &&
    isRecord(Reflect.get(value, 'hdr')) &&
    Array.isArray(violations) &&
    typeof Reflect.get(value, 'dlqRouted') === 'boolean' &&
    isNonEmptyString(Reflect.get(value, 'probedAt'))
  );
};
