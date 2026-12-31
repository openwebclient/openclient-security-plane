# Local Ingestion Dev Stack (`infra/ingest-local`)

Docker Compose environment providing **MinIO** (S3-compatible source/packaged buckets), **LocalStack** (SQS + DLQ redrive + DynamoDB state table), and an **ffmpeg** reference worker for end-to-end local ingestion acceptance testing.

## Quick Start

Start the stack and wait for bootstrap containers (`minio-init`, `localstack-init`):

```bash
docker compose -f infra/ingest-local/docker-compose.yml up -d
```

Run the local ingestion acceptance verification floor:

```bash
npm run test:ingest:acceptance
```

Emit a deterministic CSV report:

```bash
node scripts/run-ingest-acceptance.ts --format csv --out /tmp/ingest-acceptance.csv
```

Tear down containers and volumes:

```bash
docker compose -f infra/ingest-local/docker-compose.yml down -v
```

## Provisioned Resources

| Service | Endpoint | Provisioned Resources |
| :--- | :--- | :--- |
| `minio` | `http://127.0.0.1:9000` (Console `:9001`) | Buckets: `ingest-source`, `ingest-packaged` |
| `localstack` | `http://127.0.0.1:4566` | SQS: `ingest-jobs` -> `ingest-jobs-dlq` (`maxReceiveCount=3`); DynamoDB: `ingest-state` |
| `ffmpeg-worker` | Container CLI | `ffmpeg` 7.1 reference worker |
