/** Parsed semantic version components for a contract schemaVersion. */
export interface ParsedSchemaVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly raw: string;
}

const SEMVER_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;

/**
 * Parses a strict MAJOR.MINOR.PATCH semantic version string.
 */
export const parseSchemaVersion = (raw: string): ParsedSchemaVersion | null => {
  const match = SEMVER_PATTERN.exec(raw);
  if (!match) return null;

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);

  if (!Number.isInteger(major) || !Number.isInteger(minor) || !Number.isInteger(patch)) {
    return null;
  }

  return { major, minor, patch, raw };
};

/**
 * Checks whether an actual schemaVersion is compatible with the expected registry version.
 * Major versions must match; minor/patch differences within the same major are compatible.
 */
export const isSchemaVersionCompatible = (actual: string, expected: string): boolean => {
  const parsedActual = parseSchemaVersion(actual);
  const parsedExpected = parseSchemaVersion(expected);
  if (!parsedActual || !parsedExpected) return false;
  return parsedActual.major === parsedExpected.major;
};
