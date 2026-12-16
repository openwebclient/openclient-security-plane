<div align="center">

# OpenClient Security Plane — Walkthrough & Verification Demo

**Happy-path and adversarial sad-path verification across RFC 8628 QR activation, OAuth 2.1 replay revocation, concurrent stream leases, KMS vault refresh, and CDK IAM assertions.**

[<kbd>&nbsp;Back to README&nbsp;</kbd>](./README.md) [<kbd>&nbsp;OpenAPI 3.1 Contract&nbsp;</kbd>](./open-api.yaml)

</div>

---

## 1. Automated Verification Walkthrough (`$0` AWS Spend)

Run the full offline verification suite (unit + synthesized CloudFormation IAM audit + live local HTTP wire protocol):

```bash
npm run typecheck
npm run lint
npm run test:coverage:gate
npm run quality:check
npm run rfc:score
```

- **`rfc:score` (RFC-001 §10.5 Executable Compliance Gate):** Scores PR diffs `0–100` against the pinned `bbcawodu/engineering-rfcs@v2.6` manifest (overrideable via `vars.RFC_REPO` / `--rfc-source`), flagging wildcard IAM, `process.env` in controllers, and `any` escapes with exact `file:line` fix suggestions and SARIF annotations while keeping `--ai-advisory` strictly non-blocking (`FM-1`..`FM-4`).

Expected results:
- **`test:unit` (57/57 PASS):** RFC 8628 device activation, OAuth 2.1 refresh-token replay family revocation, `BEX-*` entitlement gates, concurrent lease acquisition/heartbeat/release, all HTTP controller validation/error envelopes, DynamoDB conditional/TTL storage, KMS envelope encryption, `429` no-retry, corrupt-token remediation, config permutation `TypeError`s, and recursive audit redaction.
- **`test:cdk` (4/4 PASS):** Asserts zero `*` actions/resources across all synthesized IAM policies, verifies per-function `dynamodb:LeadingKeys` isolation and split KMS key boundaries, and confirms the GitHub OIDC deploy role enforces repo/branch `sub` + an IAM Permission Boundary.
- **`test:wire` (5/5 PASS):** Exercises the full HTTP wire protocol end-to-end plus malformed JSON, >64KB payload rejection, and `404` framing guards (supports `SECURITY_PLANE_LIVE_URL` override for live AWS stages).
- **`test:coverage:gate` (PASS):** `99.84%` lines / `93.19%` branches / `99.06%` functions (exceeding the `80% / 75% / 80%` merge-gate safety floor).

---

## 2. Interactive Happy & Sad Path Demo (`curl`)

Start the local wire-protocol server:

```bash
npm run dev:server
```

### Happy Path A — RFC 8628 Smart TV QR Activation & JWKS Verification
1. Fetch public signing keys (`/.well-known/jwks.json`):
   ```bash
   curl -s http://127.0.0.1:4190/.well-known/jwks.json
   ```
2. Start device activation from a Smart TV (`POST /v1/device-auth/start`) and approve from a second-screen phone (`POST /v1/device-auth/approve`), then exchange (`POST /v1/device-auth/token`) to receive an `ES256` access JWT and generation-1 rotating refresh token.

### Sad Path B — OAuth 2.1 Refresh-Token Replay Attack (`401 TOKEN_REUSE_REVOKED`)
1. Rotate the refresh token once (`POST /v1/tokens/refresh` → `generation: 2`).
2. Replay the already-rotated generation-1 refresh token:
   - Server responds `401 Unauthorized` with `errorCode: "TOKEN_REUSE_REVOKED"`.
   - Emits a `HIGH`-severity redacted `SECURITY_TOKEN_REUSE_DETECTED` audit record.
   - Revokes the entire `familyId` so even the legitimate generation-2 token is immediately invalidated.

### Sad Path C — Authoritative Concurrent Stream Limit (`429 BEX-STREAM-LIMIT-REACHED`)
1. Authorize playback on TV-1 (`POST /v1/playback/authorize`) for a 1-stream user → receives `leaseId`, `playbackToken`, `drmLicenseToken`, and `CloudFront-Policy` / `CloudFront-Signature` cookies.
2. Attempt playback simultaneously from TV-2 → blocked with `429` + `BEX-STREAM-LIMIT-REACHED`.
3. Release TV-1 (`DELETE /v1/playback/leases/<leaseId>?userId=<userId>`) → TV-2 immediately succeeds.
