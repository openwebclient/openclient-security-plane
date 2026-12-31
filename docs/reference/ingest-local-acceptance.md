<div align="center">

# Local Ingestion Acceptance & Dev Stack

**`openclient-security-plane` — Docker Compose (MinIO + LocalStack + ffmpeg), corpus generator, golden-file verification, idempotency, per-stage DLQ recovery, and `< 3x` realtime benchmark**

[<kbd>&nbsp;Reference Home&nbsp;</kbd>](./README.md) [<kbd>&nbsp;Docker Compose Stack&nbsp;</kbd>](../../infra/ingest-local/README.md) [<kbd>&nbsp;Service Acceptance&nbsp;</kbd>](./service-acceptance-template.md)

</div>

## Purpose

`ingest-local-acceptance` provides a deterministic, fail-closed verification floor for the media ingestion pipeline (`upload -> probe -> transcode -> package -> publish`):

1. **Local Dev Stack**: `infra/ingest-local/docker-compose.yml` provisions MinIO (`ingest-source`, `ingest-packaged`), LocalStack (`ingest-jobs`, `ingest-jobs-dlq`, `ingest-state`), and an `ffmpeg` worker.
2. **Corpus Fixture Generator**: `generateCorpusFixture` builds deterministic `MediaAsset`, `ProbeResult`, `TranscodeJob`, `PackagingProfile`, HLS master manifest, per-rung playlists, BIF trickplay index, and WebVTT subtitles (default: 10-minute 1080p reference asset).
3. **Golden-File Comparison**: `compareGoldenArtifacts` verifies SHA-256 digests and structural parity across master manifest, rungs, BIF index, and subtitles.
4. **Duplicate-Submit Idempotency**: `LocalIngestionPipeline.verifyDuplicateSubmitIdempotency` proves re-submitting with the same idempotency key returns the original `jobId` with zero extra side effects.
5. **Per-Stage Failure Injection & DLQ Recovery**: Injects transient faults at every pipeline stage (`upload`, `probe`, `transcode`, `package`, `publish`), verifies retry exhaustion into `ingest-jobs-dlq`, and proves replay recovery to `completed`.
6. **Reference Worker Performance**: Enforces `< 3x` realtime (`realtimeMultiplier < 3`) on the 10-minute (`600,000 ms`) 1080p asset.

## Configuration & Precedence

Precedence order (highest wins):

1. Explicit `resolveIngestAcceptanceConfig(overrides, env)` arguments
2. Allowlisted environment variables:
   - `INGEST_ACCEPTANCE_MINIO_ENDPOINT` (default `http://127.0.0.1:9000`)
   - `INGEST_ACCEPTANCE_LOCALSTACK_ENDPOINT` (default `http://127.0.0.1:4566`)
   - `INGEST_ACCEPTANCE_SOURCE_BUCKET` (default `ingest-source`)
   - `INGEST_ACCEPTANCE_PACKAGED_BUCKET` (default `ingest-packaged`)
   - `INGEST_ACCEPTANCE_QUEUE_NAME` (default `ingest-jobs`)
   - `INGEST_ACCEPTANCE_DLQ_NAME` (default `ingest-jobs-dlq`)
   - `INGEST_ACCEPTANCE_MAX_REALTIME_MULTIPLIER` (default `3`)
   - `INGEST_ACCEPTANCE_ASSET_DURATION_MS` (default `600000`)
   - `INGEST_ACCEPTANCE_MAX_STAGE_RETRIES` (default `2`)
   - `INGEST_ACCEPTANCE_STRICT_GOLDEN` (default `true`)
3. `DEFAULT_INGEST_ACCEPTANCE_CONFIG` (`schemaVersion: "1.0.0"`)

Invalid values fail closed with `IngestAcceptanceError` (`INVALID_INGEST_ACCEPTANCE_CONFIG`).

## CLI & Programmatic Usage

```bash
npm run test:ingest:acceptance
```

Write deterministic CSV or JSON to a file:

```bash
node scripts/run-ingest-acceptance.ts --format csv --out /tmp/ingest-acceptance.csv
```

## Schema Versioning & Rollback

- Reports include `schemaVersion: "1.0.0"` validated against `INGEST_ACCEPTANCE_REPORT_SCHEMA` (JSON Schema Draft 2020-12).
- **Rollback**: Remove `src/ingestAcceptance/`, `infra/ingest-local/`, and `scripts/run-ingest-acceptance.ts`; no existing DynamoDB tables or API Gateway routes are modified.
