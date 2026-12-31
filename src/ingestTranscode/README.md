# `ingest-transcode-package`

Deterministic per-title CMAF/fMP4 HLS + DASH transcode and packaging fan-out for `openclient-security-plane`.

## Problem & Capability

Encoding pipelines fail silently or waste bitrate when static ladders upscale low-resolution sources, drop subtitle tracks, or accept insecure DRM defaults in production. `ingest-transcode-package` enforces:

- **Per-title complexity-driven ladders:** Scales bitrates by `low` (`0.78x`), `medium` (`1.0x`), or `high` (`1.25x`) complexity (or bounded `complexityScore` in `[0.1, 2.0]`) and never upscales above source resolution.
- **Audio & subtitle planning:** Emits AAC stereo (`128 kbps`) + EC-3 surround (`384 kbps` for `>= 6` channels) and normalizes subtitles to `webvtt` or `ttml`.
- **Fail-closed DRM hooks:** `ci` mode defaults to `clearkey` (and rejects non-clearkey); `prod` mode defaults to `widevine` + `fairplay` with `86400s` key rotation (and forbids `clearkey`).
- **Deterministic manifests & audit:** Emits HLS Master Playlist (`#EXTM3U`), DASH MPD (`<MPD>`), `PublishedManifest`, and `TranscodeAuditDecision` persisted to DynamoDB.

## Programmatic Usage

```ts
import { IngestTranscodeService } from '#src/ingestTranscode/index';

const result = await service.planAndPersistFanout({
  tenantId: 'tenant-1',
  assetId: 'asset-123',
  probeResult,
  mode: 'ci',
  packagingFormat: 'cmaf',
  complexityTier: 'high',
});
```

## CLI Usage

```bash
node --experimental-strip-types -e "import('./src/ingestTranscode/cli.ts').then(m => m.runIngestTranscodeCli(process.argv.slice(1)))" --input payload.json --mode ci --format cmaf
```

## Schema Versioning & Rollout

- All contracts carry `schemaVersion: "1.0.0"`. Additive optional fields preserve backwards compatibility; breaking changes require a major version bump.
- Existing consumers of `IngestProbeService` are unaffected; `IngestTranscodeService` is opt-in and activates only for assets in `ready` status.
