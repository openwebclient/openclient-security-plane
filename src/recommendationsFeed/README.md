# Recommendations & Feed Projection Service

Deterministic, event-driven recommendations feed projection with versioned A/B ranking via feature flags and HMAC-signed partner webhooks with exponential-backoff retry and DLQ persistence.

## Architecture & Data Flow
1. **Validation & Idempotency**: `RecommendationsFeedService.projectFeed` validates identifiers, view events, and catalog bounds, then claims per-`clientEventId` DynamoDB receipts so replayed batches never double-count affinity.
2. **A/B Feature-Flag Evaluation**: `evaluateAbVariant` hashes `accountId:profileId:experimentKey` (SHA-256 mod 100) for deterministic bucketing, with explicit `overrideVariant` and `enabled: false` holdback support.
3. **Deterministic Versioned Ranking**: `computeRecommendationsProjection` scores items using variant weights (`control_v1`, `freshness_v2`, `affinity_v2`), suppresses `dismissed` and `watch_completed` items, and breaks score ties by `mediaId` ascending.
4. **Partner Webhooks (HMAC + Retry + DLQ)**: `dispatchPartnerWebhook` signs `${timestampSec}.${body}` with `HMAC-SHA256` (`x-openclient-signature: v1=<hex>`), retries `429`/`5xx`/transport failures with bounded exponential backoff, and persists `PartnerWebhookDlqRecord` (payload SHA-256 only, never secrets) on exhaustion or non-retryable `4xx`.

## Configuration & Precedence
1. Explicit `abConfig.overrideVariant` (or CLI `--variant <variant>`) takes highest precedence.
2. When `abConfig.enabled` is `false`, `abConfig.defaultVariant` is selected.
3. Otherwise `bucket < abConfig.rolloutPercent` selects `abConfig.treatmentVariant`.
4. `customWeights` overrides individual fields of `VARIANT_RANKING_WEIGHTS[variant]` within `[0, 1]`.

## CLI Usage
```bash
node --input-type=module -e "import { runRecommendationsFeedCli } from './src/recommendationsFeed/cli.ts'; ..."
```
Supports `--input <path>`, `--variant control_v1|freshness_v2|affinity_v2`, `--format json|csv`, and `--help`. Invalid inputs return exit code `1` with actionable `stderr`.

## Failure Behavior & Rollback
- All validation, config, lookup, and webhook configuration errors throw `RecommendationsFeedError` with stable `RECOMMENDATIONS_*` codes.
- Rollback/opt-out: set `abConfig.enabled = false` or `abConfig.overrideVariant = 'control_v1'` to revert immediately to `rank-v1.0`.
