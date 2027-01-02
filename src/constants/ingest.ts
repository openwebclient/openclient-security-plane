/**
 * Shared required property names for downstream ingest stage schemas that consume a probe result.
 */
export const INGEST_PROBE_STAGE_REQUIRED_FIELDS = Object.freeze([
  'tenantId',
  'assetId',
  'probeResult',
] as const);
