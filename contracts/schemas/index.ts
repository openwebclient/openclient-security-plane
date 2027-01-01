import type { IngestContractName, JsonSchemaDefinition } from '../types/index.ts';
import { INGEST_ERROR_SCHEMA } from './ingestErrorSchema.ts';
import { MEDIA_ASSET_SCHEMA } from './mediaAssetSchema.ts';
import { PACKAGING_PROFILE_SCHEMA } from './packagingProfileSchema.ts';
import { PROBE_RESULT_SCHEMA } from './probeResultSchema.ts';
import { PUBLISHED_MANIFEST_SCHEMA } from './publishedManifestSchema.ts';
import { TRANSCODE_JOB_SCHEMA } from './transcodeJobSchema.ts';

/** Map of all canonical ingestion contract names to their JSON Schema definitions. */
export const INGEST_SCHEMAS: Readonly<Record<IngestContractName, JsonSchemaDefinition>> = {
  MediaAsset: MEDIA_ASSET_SCHEMA,
  ProbeResult: PROBE_RESULT_SCHEMA,
  TranscodeJob: TRANSCODE_JOB_SCHEMA,
  PackagingProfile: PACKAGING_PROFILE_SCHEMA,
  PublishedManifest: PUBLISHED_MANIFEST_SCHEMA,
  IngestError: INGEST_ERROR_SCHEMA,
};

export {
  INGEST_SCHEMA_ID_BASE,
  isJsonSchemaType,
  JSON_SCHEMA_DRAFT_2020_12,
  JSON_SCHEMA_TYPES,
  type JsonSchemaType,
} from './common.ts';
export { INGEST_ERROR_SCHEMA } from './ingestErrorSchema.ts';
export { MEDIA_ASSET_SCHEMA } from './mediaAssetSchema.ts';
export { PACKAGING_PROFILE_SCHEMA } from './packagingProfileSchema.ts';
export { PROBE_RESULT_SCHEMA } from './probeResultSchema.ts';
export { PUBLISHED_MANIFEST_SCHEMA } from './publishedManifestSchema.ts';
export { TRANSCODE_JOB_SCHEMA } from './transcodeJobSchema.ts';
export {
  buildL0OpenApiDocument,
  L0_COMPONENT_SCHEMAS,
  type L0OpenApiDocument,
  type L0OpenApiOptions,
} from './l0Schemas.ts';
export { L1_ADMIN_INGEST_SCHEMAS } from './l1AdminIngestSchemas.ts';
export { INGEST_ACCEPTANCE_REPORT_SCHEMA } from './ingestAcceptanceSchema.ts';
export { INGEST_INTAKE_MANIFEST_SCHEMA } from './ingestIntakeSchema.ts';
export { INGEST_PROBE_RECORD_SCHEMA } from './ingestProbeSchema.ts';
