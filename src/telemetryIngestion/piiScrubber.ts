import { createHash } from 'node:crypto';
import { DEFAULT_PII_SENSITIVE_KEYS, TELEMETRY_LIMITS } from './constants.ts';
import {
  PII_SCRUB_MODES,
  type PiiScrubConfig,
  type PiiScrubMode,
} from './contracts.ts';
import { isPlainObject } from './guards.ts';

const EMAIL_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const IPV4_PATTERN = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._-]{12,}\b/gi;

/** Result of scrubbing PII/secrets from a telemetry payload. */
export interface ScrubPayloadResult {
  readonly payload: Readonly<Record<string, unknown>>;
  readonly scrubbedFields: readonly string[];
}

function hashValue(raw: string, salt: string): string {
  const digest = createHash('sha256').update(`${salt}:${raw}`).digest('hex').slice(0, 16);
  return `sha256:${digest}`;
}

function maskValue(raw: string, mode: PiiScrubMode, salt: string): string {
  return mode === PII_SCRUB_MODES.HASH
    ? hashValue(raw, salt)
    : TELEMETRY_LIMITS.redactedPlaceholder;
}

function isSensitiveKey(key: string, sensitiveKeys: readonly string[]): boolean {
  const normalized = key.toLowerCase();
  return sensitiveKeys.some(
    (fragment) => normalized === fragment || normalized.includes(fragment),
  );
}

function scrubStringPatterns(
  value: string,
  mode: PiiScrubMode,
  salt: string,
): { readonly next: string; readonly changed: boolean } {
  let changed = false;
  const replaceMatch = (match: string): string => {
    changed = true;
    return maskValue(match, mode, salt);
  };

  const next = value
    .replace(BEARER_PATTERN, replaceMatch)
    .replace(EMAIL_PATTERN, replaceMatch)
    .replace(IPV4_PATTERN, replaceMatch);

  return { next, changed };
}

function scrubNode(
  value: unknown,
  path: string,
  mode: PiiScrubMode,
  salt: string,
  sensitiveKeys: readonly string[],
  scrubbed: Set<string>,
): unknown {
  if (typeof value === 'string') {
    const { next, changed } = scrubStringPatterns(value, mode, salt);
    if (changed && path.length > 0) {
      scrubbed.add(path);
    }
    return next;
  }

  if (Array.isArray(value)) {
    return value.map((item, index) =>
      scrubNode(item, `${path}[${index}]`, mode, salt, sensitiveKeys, scrubbed),
    );
  }

  if (!isPlainObject(value)) {
    return value;
  }

  const sortedKeys = Object.keys(value).sort((a, b) => a.localeCompare(b));
  const result: Record<string, unknown> = {};

  for (const key of sortedKeys) {
    const childPath = path.length > 0 ? `${path}.${key}` : key;
    const rawChild = value[key];

    if (isSensitiveKey(key, sensitiveKeys) && rawChild !== undefined && rawChild !== null) {
      scrubbed.add(childPath);
      result[key] = maskValue(String(rawChild), mode, salt);
    } else {
      result[key] = scrubNode(rawChild, childPath, mode, salt, sensitiveKeys, scrubbed);
    }
  }

  return result;
}

/**
 * Deterministically scrubs PII and secret fields from a telemetry payload
 * using key-name matching and inline value pattern detection.
 */
export function scrubTelemetryPayload(
  payload: Readonly<Record<string, unknown>>,
  config?: PiiScrubConfig,
): ScrubPayloadResult {
  const mode = config?.mode ?? PII_SCRUB_MODES.REDACT;
  const salt = config?.hashSalt ?? '';
  const extraKeys = (config?.sensitiveKeys ?? []).map((key) => key.toLowerCase());
  const sensitiveKeys = [...DEFAULT_PII_SENSITIVE_KEYS, ...extraKeys];
  const scrubbed = new Set<string>();

  const nextPayload = scrubNode(payload, '', mode, salt, sensitiveKeys, scrubbed);

  return {
    payload: isPlainObject(nextPayload) ? nextPayload : {},
    scrubbedFields: Array.from(scrubbed).sort((a, b) => a.localeCompare(b)),
  };
}
