# `ingest-trickplay-subtitles`

Deterministic trickplay (BIF + WebVTT sprite sheets) and subtitle normalization (`ASS`/`SSA`/`SRT` -> `WebVTT` with BCP-47 language tags) workers for `openclient-security-plane`.

## Problem & Capability

Media players and scrubbers break when thumbnail tracks drift out of sync or subtitle tracks use inconsistent encodings and non-standard language codes. `ingest-trickplay-subtitles` enforces:

- **Trickplay BIF & Sprite WebVTT:** Generates deterministic `BifIndexEntry[]` (with standard `\x89BIF\r\n\x1a\n` 64-byte header) and `thumbnails.vtt` `#xywh=x,y,w,h` sprite-sheet cues.
- **Subtitle Normalization:** Parses `srt`, `ass`, `ssa`, and `webvtt` into canonical `WEBVTT` with `Kind: captions` and `Language: <bcp47Tag>`, failing closed on malformed cues or empty inputs.
- **BCP-47 Language Tagging:** Normalizes ISO 639-1/639-2 codes (e.g., `eng` -> `en`, `fre` -> `fr`, `en_US` -> `en-US`) and rejects invalid tags.
- **Fail-Closed Persistence & Audit:** Verifies asset readiness (`ready`), persists records to DynamoDB, and emits audit events without logging raw subtitle payloads or secrets.

## Programmatic Usage

```ts
import { IngestTrickplaySubtitlesService } from '#src/ingestTrickplaySubtitles/index';

const result = await service.processAndPersist({
  tenantId: 'tenant-1',
  assetId: 'asset-123',
  probeResult,
  mode: 'ci',
  trickplay: { intervalSeconds: 10, outputFormat: 'both' },
  subtitles: [{ sourceFormat: 'srt', language: 'eng', rawContent: '1\n00:00:01,000 --> 00:00:03,000\nHello\n' }],
});
```

## CLI Usage

```bash
node --experimental-strip-types -e "import('./src/ingestTrickplaySubtitles/cli.ts').then(m => m.runIngestTrickplaySubtitlesCli(process.argv.slice(1)))" --input payload.json --mode ci --output-format both
```

## Schema Versioning & Rollout

- All contracts carry `schemaVersion: "1.0.0"`. Additive optional fields preserve backwards compatibility.
- Existing consumers of `IngestProbeService` and `IngestTranscodeService` are unaffected; `IngestTrickplaySubtitlesService` is opt-in for assets in `ready` status.
