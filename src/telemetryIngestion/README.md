# Telemetry Ingestion (`telemetryIngestion`)

Deterministic batched telemetry ingestion pipeline (`API -> queue -> processor -> warehouse`) with a versioned schema registry, configurable PII/secret scrubber, atomic `eventId` idempotency, and sampled QoE channel routing.

## Architecture

1. **Schema Registry (`TelemetrySchemaRegistry`)**: Validates each event against `(eventType, schemaVersion)` contracts, payload byte limits (`32,768` bytes), required fields, and field types. Enforces `backward` or `strict` schema compatibility on registration.
2. **Sampled QoE Channel (`evaluateQoeSample`)**: Routes `standard` events at `1.0` and deterministically samples `qoe` events by SHA-256 hash of `tenantId:(sessionId|eventId)` against `sampleRate` (default `0.1`), with optional `alwaysSampleErrors`.
3. **PII Scrubber (`scrubTelemetryPayload`)**: Deterministically redacts (`[REDACTED]`) or hashes (`sha256:<hex>`) sensitive keys (`email`, `ip`, `token`, `password`, `secret`, `authorization`, `cookie`, `ssn`, `phone`, plus custom `sensitiveKeys`) and inline email, IPv4, and Bearer token patterns.
4. **Idempotent Persistence (`TelemetryIngestionService` & `telemetryStore`)**: Claims atomic `EVENT_RECEIPT#<eventId>` conditional receipts in `DynamoDocumentStore` so re-ingesting an `eventId` never duplicates queue or warehouse writes.

## Configuration & Defaults

| Setting | Default | Override |
| --- | --- | --- |
| `maxBatchSize` | `100` | Fixed safety bound |
| `maxEventPayloadBytes` | `32768` | Fixed safety bound |
| `defaultQoeSampleRate` | `0.1` | `qoeSampling.sampleRate` / `--qoe-rate` |
| `piiScrub.mode` | `redact` | `piiScrub.mode` / `--pii-mode` |

## CLI Usage

```bash
telemetry-ingestion --input batch.json --pii-mode redact --qoe-rate 0.25
```

Exits `0` with deterministic `TelemetryBatchResult` JSON on stdout, or `1` with structured `{ error: { code, message } }` JSON on stderr.
