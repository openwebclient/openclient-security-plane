/**
 * Canonical time-unit conversion constants.
 */
export const MS_PER_SECOND = 1000;

/**
 * Frozen registry of canonical time-unit conversion constants.
 */
export const TIME_CONSTANTS = Object.freeze({
  MS_PER_SECOND,
} as const);
