import {
  INGEST_PROBE_ERROR_CODES,
  MEDIA_STREAM_KINDS,
  type IngestProbePolicy,
  type IngestProbePolicyViolation,
} from '#contracts/index';
import { DEFAULT_INGEST_PROBE_POLICY } from './constants.ts';
import type { ParsedProbeExtraction } from './ffprobeParser.ts';

/** Merges caller policy overrides with `DEFAULT_INGEST_PROBE_POLICY`. */
export function resolveIngestProbePolicy(override?: Partial<IngestProbePolicy>): IngestProbePolicy {
  if (!override) return DEFAULT_INGEST_PROBE_POLICY;

  return Object.freeze({
    ...DEFAULT_INGEST_PROBE_POLICY,
    ...override,
    allowedContainers: override.allowedContainers
      ? override.allowedContainers.map((c) => c.trim().toLowerCase())
      : DEFAULT_INGEST_PROBE_POLICY.allowedContainers,
    allowedVideoCodecs: override.allowedVideoCodecs
      ? override.allowedVideoCodecs.map((c) => c.trim().toLowerCase())
      : DEFAULT_INGEST_PROBE_POLICY.allowedVideoCodecs,
    allowedAudioCodecs: override.allowedAudioCodecs
      ? override.allowedAudioCodecs.map((c) => c.trim().toLowerCase())
      : DEFAULT_INGEST_PROBE_POLICY.allowedAudioCodecs,
    allowedSubtitleCodecs: override.allowedSubtitleCodecs
      ? override.allowedSubtitleCodecs.map((c) => c.trim().toLowerCase())
      : DEFAULT_INGEST_PROBE_POLICY.allowedSubtitleCodecs,
    requiredSubtitleLanguages: override.requiredSubtitleLanguages
      ? override.requiredSubtitleLanguages.map((lang) => lang.trim().toLowerCase())
      : DEFAULT_INGEST_PROBE_POLICY.requiredSubtitleLanguages,
  });
}

function validateLoudness(
  extraction: ParsedProbeExtraction,
  policy: IngestProbePolicy,
  violations: IngestProbePolicyViolation[],
): void {
  const loudness = extraction.loudness;
  if (!loudness) return;

  if (loudness.integratedLufs < policy.loudnessMinLufs || loudness.integratedLufs > policy.loudnessMaxLufs) {
    violations.push({
      code: INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION,
      rule: 'loudness.integratedLufs',
      message: `Integrated loudness ${loudness.integratedLufs} LUFS is outside [${policy.loudnessMinLufs}, ${policy.loudnessMaxLufs}].`,
      actual: String(loudness.integratedLufs),
      expected: `${policy.loudnessMinLufs}..${policy.loudnessMaxLufs}`,
    });
  }

  if (loudness.truePeakDbtp !== undefined && loudness.truePeakDbtp > policy.maxTruePeakDbtp) {
    violations.push({
      code: INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION,
      rule: 'loudness.truePeakDbtp',
      message: `True peak ${loudness.truePeakDbtp} dBTP exceeds ceiling ${policy.maxTruePeakDbtp} dBTP.`,
      actual: String(loudness.truePeakDbtp),
      expected: `<=${policy.maxTruePeakDbtp}`,
    });
  }
}

/** Validates a parsed probe extraction against `IngestProbePolicy` with deterministic violation ordering. */
export function validateProbeAgainstPolicy(
  extraction: ParsedProbeExtraction,
  policy: IngestProbePolicy = DEFAULT_INGEST_PROBE_POLICY,
): ReadonlyArray<IngestProbePolicyViolation> {
  const violations: IngestProbePolicyViolation[] = [];
  const { probeResult } = extraction;

  if (!policy.allowedContainers.includes(probeResult.containerFormat)) {
    violations.push({
      code: INGEST_PROBE_ERROR_CODES.UNSUPPORTED_CONTAINER,
      rule: 'container.allowed',
      message: `Container "${probeResult.containerFormat}" is not allowlisted.`,
      actual: probeResult.containerFormat,
      expected: policy.allowedContainers.join(','),
    });
  }

  if (probeResult.durationMs < policy.minDurationMs || probeResult.durationMs > policy.maxDurationMs) {
    violations.push({
      code: INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION,
      rule: 'duration.bounds',
      message: `Duration ${probeResult.durationMs}ms is outside [${policy.minDurationMs}, ${policy.maxDurationMs}].`,
      actual: String(probeResult.durationMs),
      expected: `${policy.minDurationMs}..${policy.maxDurationMs}`,
    });
  }

  const videoStreams = probeResult.streams.filter((s) => s.kind === MEDIA_STREAM_KINDS.VIDEO);
  const audioStreams = probeResult.streams.filter((s) => s.kind === MEDIA_STREAM_KINDS.AUDIO);
  const subtitleStreams = probeResult.streams.filter((s) => s.kind === MEDIA_STREAM_KINDS.SUBTITLE);

  if (policy.requireVideoStream && videoStreams.length === 0) {
    violations.push({ code: INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION, rule: 'streams.video.required', message: 'At least one video stream is required.' });
  }
  if (policy.requireAudioStream && audioStreams.length === 0) {
    violations.push({ code: INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION, rule: 'streams.audio.required', message: 'At least one audio stream is required.' });
  }
  if (policy.requireSubtitleStream && subtitleStreams.length === 0) {
    violations.push({ code: INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION, rule: 'streams.subtitle.required', message: 'At least one subtitle stream is required.' });
  }

  for (const v of videoStreams) {
    if (!policy.allowedVideoCodecs.includes(v.codec)) {
      violations.push({ code: INGEST_PROBE_ERROR_CODES.UNSUPPORTED_CODEC, rule: 'codec.video.allowed', message: `Video codec "${v.codec}" is not allowlisted.`, actual: v.codec, expected: policy.allowedVideoCodecs.join(',') });
    }
  }
  for (const a of audioStreams) {
    if (!policy.allowedAudioCodecs.includes(a.codec)) {
      violations.push({ code: INGEST_PROBE_ERROR_CODES.UNSUPPORTED_CODEC, rule: 'codec.audio.allowed', message: `Audio codec "${a.codec}" is not allowlisted.`, actual: a.codec, expected: policy.allowedAudioCodecs.join(',') });
    }
  }
  for (const sub of subtitleStreams) {
    if (!policy.allowedSubtitleCodecs.includes(sub.codec)) {
      violations.push({ code: INGEST_PROBE_ERROR_CODES.UNSUPPORTED_CODEC, rule: 'codec.subtitle.allowed', message: `Subtitle codec "${sub.codec}" is not allowlisted.`, actual: sub.codec, expected: policy.allowedSubtitleCodecs.join(',') });
    }
  }

  const presentLangs = new Set(subtitleStreams.map((s) => s.language).filter((l): l is string => l !== undefined));
  for (const reqLang of policy.requiredSubtitleLanguages) {
    if (!presentLangs.has(reqLang)) {
      violations.push({ code: INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION, rule: 'subtitles.language.coverage', message: `Required subtitle language "${reqLang}" is missing.`, expected: reqLang });
    }
  }

  const observedBitrate = extraction.formatBitrateBps ?? probeResult.streams.reduce((sum, s) => sum + (s.bitrateBps ?? 0), 0);
  if (observedBitrate > policy.maxBitrateBps) {
    violations.push({
      code: INGEST_PROBE_ERROR_CODES.POLICY_VIOLATION,
      rule: 'bitrate.max',
      message: `Bitrate ${observedBitrate} bps exceeds ceiling ${policy.maxBitrateBps} bps.`,
      actual: String(observedBitrate),
      expected: `<=${policy.maxBitrateBps}`,
    });
  }

  validateLoudness(extraction, policy, violations);

  return [...violations].sort((a, b) => a.rule.localeCompare(b.rule) || a.code.localeCompare(b.code));
}
