/**
 * Canonical CLI flags shared across OpenClient Security Plane service CLIs.
 * @module constants/cli
 */

/** Shared CLI flag literals used across service entrypoints. */
export const SERVICE_CLI_FLAGS = Object.freeze({
  HELP: '--help',
  HELP_SHORT: '-h',
  INPUT: '--input',
  MODE: '--mode',
  FORMAT: '--format',
  OUTPUT_FORMAT: '--output-format',
  LOCALE: '--locale',
  IF_NONE_MATCH: '--if-none-match',
  VARIANT: '--variant',
  PII_MODE: '--pii-mode',
  QOE_RATE: '--qoe-rate',
} as const);

/** Union of all canonical service CLI flag literals. */
export type ServiceCliFlag = (typeof SERVICE_CLI_FLAGS)[keyof typeof SERVICE_CLI_FLAGS];

const VALID_SERVICE_CLI_FLAGS: ReadonlySet<string> = new Set(Object.values(SERVICE_CLI_FLAGS));

/** Runtime guard checking whether a token is a known `ServiceCliFlag`. */
export function isServiceCliFlag(value: unknown): value is ServiceCliFlag {
  return typeof value === 'string' && VALID_SERVICE_CLI_FLAGS.has(value);
}
