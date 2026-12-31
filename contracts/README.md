# Ingestion Data Contracts & Schema Registry

Versioned TypeScript contracts, Draft 2020-12 JSON Schemas, runtime hop validation, and deterministic JSON serialization for the media ingestion pipeline.

## Canonical Contracts (`schemaVersion: 1.0.0`)

| Contract | Purpose | Required `schemaVersion` |
| --- | --- | --- |
| `MediaAsset` | Source media upload metadata & SHA-256 checksum | `1.0.0` |
| `ProbeResult` | Container & elementary stream inspection output | `1.0.0` |
| `TranscodeJob` | Encoding worker job & rendition targets | `1.0.0` |
| `PackagingProfile` | HLS / DASH / CMAF segmentation & DRM policy | `1.0.0` |
| `PublishedManifest` | CDN master manifest & playable variant URIs | `1.0.0` |
| `IngestError` | Structured pipeline failure envelope | `1.0.0` |

## Versioning & Compatibility Policy

- All contracts require a strict semantic `schemaVersion` (`MAJOR.MINOR.PATCH`).
- **Major-version compatibility:** A registry entry at `1.0.0` accepts `1.x.y` payloads and rejects `0.x.y` or `2.x.y` payloads with `UNSUPPORTED_SCHEMA_VERSION`.
- **Fail-closed legacy handling:** Unversioned payloads (missing `schemaVersion`) fail closed with `MISSING_SCHEMA_VERSION` rather than silently coercing.
- **Closed object schemas:** All contract schemas set `additionalProperties: false` so unexpected fields fail with `SCHEMA_VALIDATION_FAILED`.

## Programmatic Usage

```ts
import {
  createDefaultSchemaRegistry,
  deserializeContract,
  serializeContract,
} from 'openclient-security-plane/contracts';

const registry = createDefaultSchemaRegistry();

// Validate at a pipeline hop (throws ContractValidationError on failure)
const validated = registry.assertValid('MediaAsset', payload, { hop: 'upload-ingress' });

// Deterministic canonical JSON serialization (sorted keys)
const wireJson = serializeContract(registry, 'MediaAsset', validated, { hop: 'probe-dispatch' });
const parsed = deserializeContract(registry, 'MediaAsset', wireJson, { hop: 'probe-worker' });
```

## Typed Error Codes

`ContractValidationError` exposes `code`, `contractName`, `schemaVersion`, `hop`, and `issues`:

- `INVALID_CONTRACT_INPUT`: Non-object or null input.
- `MISSING_SCHEMA_VERSION`: Payload omits `schemaVersion`.
- `UNSUPPORTED_SCHEMA_VERSION`: Major version mismatch or malformed semver.
- `UNKNOWN_CONTRACT`: Contract name not registered in `SchemaRegistry`.
- `SCHEMA_VALIDATION_FAILED`: Payload violates JSON Schema constraints.
- `MALFORMED_JSON`: Empty or syntactically invalid JSON string during deserialization.

## Rollback & Migration

- **Opt-in boundary:** Exported under `./contracts` (`openclient-security-plane/contracts`) without altering existing `src/` routes or handlers.
- **Rollback:** Consumers can revert to pre-registry parsing by removing the `SchemaRegistry` hop call; no database or IAM state is mutated by this module.

## L0 / L1 OpenAPI & Multipart Ingest Alignment

`contracts/types/l0Contracts.ts`, `contracts/types/l1AdminIngest.ts`, `contracts/schemas/l0Schemas.ts`, `contracts/schemas/l1AdminIngestSchemas.ts`, and `contracts/mappers/ottContractMappers.ts` align `openclient-security-plane` with `@openwebclient/backend-contract` L0/L1 schemas:

- **L0 Contracts (`1.0`):** `L0PaginationMeta`, `L0ResourceEnvelope`, `ContractError`, and `PlaybackSourceDescriptor`, plus `buildL0OpenApiDocument()` and runtime guards.
- **L1 `AdminIngestStorage` & Multipart Container Contracts:** `MultipartUploadInitInput`, `MultipartUploadInitResult`, `MultipartPartSignInput`, `MultipartPartSignResult`, `MultipartCompletedPart`, `MultipartUploadCompleteInput`, `MultipartUploadCompleteResult`, `MultipartUploadAbortInput`, `MultipartUploadAbortResult`, `ScheduledTaskSummary`, and `LibraryScanTriggerResult`.
- **Automated Drift Gate:** `contracts/__tests__/l0l1OpenApiParity.test.ts` verifies exact schema and `$ref` parity between `ott-open-api.yaml` and the canonical L0/L1 definitions.
