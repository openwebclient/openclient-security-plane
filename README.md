<div align="center">

# OpenClient Security Plane

**Zero-trust AWS Serverless IAM, RFC 8628 device activation, OAuth 2.1 replay-protected token rotation, DynamoDB stream concurrency leases, KMS edge signing, proactive TTL/SNS OAuth refresh, and a full-parity OTT Edge API.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![TypeScript Strict](https://img.shields.io/badge/TypeScript-Strict%20(0%20any)-3178C6.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![AWS CDK](https://img.shields.io/badge/AWS%20CDK-Least--Privilege%20IAM-FF9900.svg)](#3-least-privilege-iam-matrix)
[![OpenAPI 3.1](https://img.shields.io/badge/OpenAPI%203.1-41%20Verified%20Routes-10b981.svg)](#4-api-contracts-openapi-31--swagger)
[![Coverage Gate](https://img.shields.io/badge/Coverage-91.9%25%20L%20%7C%2082.9%25%20B%20%7C%2093.4%25%20F-10b981.svg)](#5-quick-start--dual-mode-verification)

**Jump to:** &nbsp; [**📚 Docs Hub →**](./docs/README.md) &nbsp;·&nbsp; [**🤖 AI Playbook →**](./docs/how-to/ai-assisted-development.md) &nbsp;·&nbsp; &nbsp; [**📜 API Contracts & Swagger →**](#4-api-contracts-openapi-31--swagger) &nbsp;·&nbsp; [**🧭 Codebase Tour →**](./CODEBASE_TOUR.md) &nbsp;·&nbsp; [**🎬 Visual Demo →**](./DEMO.md) &nbsp;·&nbsp; [**🔐 Security OpenAPI YAML →**](./open-api.yaml) &nbsp;·&nbsp; [**📺 OTT Edge OpenAPI YAML →**](./ott-open-api.yaml) &nbsp;·&nbsp; [**🔒 Security Policy →**](./SECURITY.md) &nbsp;·&nbsp; [**🤝 Contributing →**](./CONTRIBUTING.md)

</div>

> [!TIP]
> **Zero cloud spend to verify locally or in CI:** `npm run test:coverage:gate` runs unit tests, synthesized AWS CDK IAM policy assertions, live local HTTP wire-protocol tests, and an automated **41-route OpenAPI 3.1 parity check** against RFC-001 `80% / 75% / 80%` merge-gate floors, while `npm run rfc:score` scores PR diffs against the pinned `RFC-001..007 v2.32` executable manifest (`77` rules; `FM-1`..`FM-5`).

<details>
<summary><b>Table of Contents</b></summary>

1. [Key Terms (Formal & Plain Language)](#1-key-terms-formal--plain-language)
2. [Problems Solved & Architecture](#2-problems-solved--architecture)
3. [Least-Privilege IAM Matrix](#3-least-privilege-iam-matrix)
4. [API Contracts (OpenAPI 3.1 / Swagger)](#4-api-contracts-openapi-31--swagger)
5. [Quick Start & Dual-Mode Verification](#5-quick-start--dual-mode-verification)

</details>

---

## 1. Key Terms (Formal & Plain Language)

New to cloud security or streaming control planes? Every specialized term in this repo maps to a concrete engineering mechanism:

| Term | Formal Definition | Plain-Language Meaning |
| :--- | :--- | :--- |
| **Zero-Trust Security** | Security model assuming zero implicit trust in any client device or network; every call requires cryptographic verification on the server. | Never trust the browser or TV—check tokens, entitlements, and stream limits on the server on every request. |
| **Least-Privilege IAM & `LeadingKeys` ABAC** | Attribute-Based Access Control restricting each Lambda role to exact DynamoDB partition-key prefixes and API actions. | Each backend function only gets the key to its own locked drawer—if one function has a bug, it cannot touch another function's data. |
| **RFC 8628 Device Activation** | OAuth 2.0 Device Authorization Grant for input-constrained screens. | The 6-character code / QR login screen on Smart TVs so you sign in on your phone instead of typing a password with a remote. |
| **OAuth 2.1 Replay Revocation** | Single-use refresh-token rotation bound to a `familyId` and monotonic generation counter. | Every refresh token works once; if a thief replays an old token, the server instantly revokes the entire login family. |
| **KMS Asymmetric Signing & Envelope Encryption** | Signing JWTs inside AWS KMS hardware (`kms:Sign`) and encrypting partner OAuth tokens with a separate rotated symmetric key. | Private signing keys never exist in Lambda memory, and stored third-party tokens stay unreadable even if someone dumps the database. |
| **OpenAPI 3.1 (Swagger)** | Machine-readable YAML specification describing every HTTP route, auth scheme, and status code. | The living API blueprint you can open interactively in Swagger Editor or Redoc, verified in CI so docs never drift from deployed routes. |

---

## 2. Problems Solved & Architecture

Browser, Smart TV, and game console media clients cannot safely enforce five server-only security and backend boundaries on their own:

| Problem | Concrete Risk | Control-Plane Requirement | Enforcing Module |
| :--- | :--- | :--- | :--- |
| **P1 — Untrusted 10-Foot Devices & Replay Attacks** | Smart TVs/consoles cannot store OAuth secrets safely; stolen refresh tokens enable indefinite hijacking. | **RFC 8628 Device Activation + OAuth 2.1 Refresh Rotation** storing SHA-256 hashes and revoking the entire `familyId` on replay (`TOKEN_REUSE_REVOKED`). | [`deviceAuthService.ts`](./src/services/deviceAuthService.ts) |
| **P2 — Bypassable Client Policy & Concurrency Gates** | Client-side paywall, geo, maturity, and simultaneous-stream checks are trivially bypassed in DevTools. | **Authoritative DynamoDB TTL Concurrency Leases + `BEX-*` Gates** (`BEX-STREAM-LIMIT-REACHED`, `BEX-PREMIUM-REQUIRED`, `BEX-MATURED-CONTENT`, `BEX-GEO-LOCATION`). | [`playbackLeaseService.ts`](./src/services/playbackLeaseService.ts) |
| **P3 — Shareable Edge Assets & Exposed Signing Keys** | Static manifests/thumbnails can be hotlinked; keeping private JWT/CloudFront keys in Lambda env vars expands breach impact. | **KMS Asymmetric `kms:Sign` (`ECC_NIST_P256`)** minting short-lived playback/DRM JWTs + CloudFront Signed Cookies while exposing public `/.well-known/jwks.json`. | [`kmsSigner.ts`](./src/crypto/kmsSigner.ts), [`tokenUtils.ts`](./src/crypto/tokenUtils.ts) |
| **P4 — Over-Privileged Serverless IAM & Static CI Keys** | Shared `dynamodb:*` / `Resource: "*"` Lambda roles and static `AWS_ACCESS_KEY_ID` CI secrets turn one bug into full account compromise. | **Per-Function Least-Privilege IAM + `dynamodb:LeadingKeys` ABAC + GitHub OIDC Permission Boundary** verified automatically by CDK IAM assertions. | [`securityPlaneStack.ts`](./infra/securityPlaneStack.ts), [`cdkIamAssertions.test.ts`](./tests/cdkIamAssertions.test.ts) |
| **P5 — Stale Partner OAuth Tokens & Full OTT App Parity** | External OAuth tokens expire offline or leak into error logs; frontend apps also need a real DynamoDB-backed discovery/profile/history API. | **KMS Envelope Encryption + Proactive TTL → Stream → SNS Refresh** plus a thin **`OttEdgeApiFn`** implementing all 30 OTT routes behind `OTT_CATALOG#*`/`OTT_USER#*`. | [`oauthVaultService.ts`](./src/services/oauthVaultService.ts), [`ottEdgeService.ts`](./src/ott/ottEdgeService.ts) |

```mermaid
flowchart LR
    CLIENT["Browser / Smart TV / Console Client"] --> APIGW["API Gateway HTTP API v2 / Local Wire Server"]
    APIGW --> MW["Middleware DI (injectDependencies -> errorEnvelopeMiddleware)"]
    MW --> C1["DeviceAuthFn (RFC 8628 + OAuth 2.1)"]
    MW --> C2["PlaybackLeaseFn (BEX-* + Leases + Edge Signer)"]
    MW --> C3["OAuthVaultApiFn (KMS Vault Write/Status)"]
    MW --> C4["OttEdgeApiFn (30 OTT Discovery/Profile/History Routes)"]
    C1 -->|"LeadingKeys: DEVICE# / TOKEN#"| DDB["DynamoDB Single-Table (TTL + Stream + PITR)"]
    C2 -->|"LeadingKeys: LEASE#"| DDB
    C3 -->|"LeadingKeys: VAULT#"| DDB
    C4 -->|"LeadingKeys: OTT_CATALOG# / OTT_USER#"| DDB
    C1 -->|"kms:Sign Only"| KMS1["KMS Asymmetric Signing Key (P-256)"]
    C2 -->|"kms:Sign + kms:Verify"| KMS1
    C4 -->|"kms:Sign + kms:Verify"| KMS1
    C3 -->|"kms:Encrypt Only"| KMS2["KMS Symmetric Vault Key (Rotated)"]
    DDB -.->|"TTL Expiry -> Stream"| SNS["SNS OAuthRefreshTopic"]
    SNS --> W1["OAuthRefreshWorkerFn (Encrypt/Decrypt + Remediate)"]
    W1 -->|"LeadingKeys: VAULT#"| DDB
    W1 --> KMS2
```

> [!IMPORTANT]
> **Zero Private Keys in Runtime Memory:** JWTs and CloudFront policies are signed via AWS KMS asymmetric `kms:Sign` in production; the symmetric `OAuthVaultEncryptionKey` is completely isolated from authentication, playback, and OTT edge Lambdas.

---

## 3. Least-Privilege IAM Matrix

| Role | DynamoDB `LeadingKeys` Scope | KMS Permissions | Explicitly Forbidden |
| :--- | :--- | :--- | :--- |
| **`DeviceAuthRole`** | `DEVICE#*`, `USERCODE#*`, `TOKEN#*` | `kms:Sign`, `kms:GetPublicKey` on `SigningKey` | Zero access to `LEASE#*`, `VAULT#*`, `OTT_*`, or `VaultKey` |
| **`PlaybackLeaseRole`** | `LEASE#*` | `kms:Sign`, `kms:Verify`, `kms:GetPublicKey` on `SigningKey` | Zero `kms:Decrypt`; zero access to `TOKEN#*` or `VAULT#*` |
| **`OttEdgeRole`** | `OTT_CATALOG#*`, `OTT_USER#*` | `kms:Sign`, `kms:Verify`, `kms:GetPublicKey` on `SigningKey` | Zero `kms:Decrypt`; zero access to `TOKEN#*`, `LEASE#*`, or `VAULT#*` |
| **`OAuthVaultRole`** | `VAULT#*` | `kms:Encrypt` on `VaultEncryptionKey` | Zero `kms:Decrypt`; zero `kms:Sign` |
| **`OAuthRefreshWorkerRole`** | `VAULT#*` | `kms:Encrypt`, `kms:Decrypt` on `VaultEncryptionKey` + `sns:Publish` | Zero `kms:Sign`; zero access to `DEVICE#*`, `TOKEN#*`, `LEASE#*` |
| **`GitHubOidcDeployRole`** | None (CloudFormation scoped stack prefix) | None | Locked to `repo:<org>/<repo>:ref:refs/heads/<branch>` + mandatory IAM **Permission Boundary** |

<details>
<summary><b>Multi-Cloud Portability Map (AWS / GCP / Heroku / Cloudflare / Self-Hosted — RFC-003 §2.7)</b></summary>

All domain security and OTT services consume vendor-neutral TypeScript ports (`src/ports/cloudPrimitives.ts` + `KeyValueStore` / `AsymmetricSigner` / `EnvelopeCipher`), while AWS CDK (`infra/`) acts as a thin native provider adapter:

| Portable Port | AWS (Reference CDK) | GCP | Heroku / Fly.io | Cloudflare |
| :--- | :--- | :--- | :--- | :--- |
| **TTL Key-Value Store** | DynamoDB (`LeadingKeys` ABAC + TTL) | Firestore / Memorystore (IAM + TTL) | Postgres / Redis + per-role schemas | KV / Durable Objects (TTL) |
| **Asymmetric Signer** | AWS KMS `ECC_NIST_P256` | Cloud KMS `EC_SIGN_P256` | Vault Transit / HSM | WebCrypto / External HSM |
| **Vault Cipher** | Separate rotated AWS KMS Key | Separate rotated Cloud KMS Key | Vault Transit / AES-256-GCM | Workers Secrets + Envelope |
| **Async Events + DLQ** | DynamoDB Stream → SNS → SQS DLQ | Eventarc / Pub/Sub + DLQ | Redis Streams / BullMQ + DLQ | Cloudflare Queues + DLQ |
| **Compute Edge** | API Gateway v2 + ARM64 Lambda | Cloud Run / Cloud Functions | Web Dyno / Fly Machine | Cloudflare Workers |

</details>

---

## 4. API Contracts (OpenAPI 3.1 / Swagger)

This repository publishes **two authoritative OpenAPI 3.1 YAML contracts** covering all **41 deployed HTTP API v2 routes**, enforced in CI by [`tests/openApiParity.test.ts`](./tests/openApiParity.test.ts) so documentation and deployed infrastructure can never drift apart.

| Contract | Scope | Route Count | Raw YAML | Interactive Viewers (Zero Install) |
| :--- | :--- | :---: | :--- | :--- |
| **Security Control Plane API** | Device login, refresh-token rotation, stream leases, KMS JWKS, encrypted partner vault | **11 routes** | [`open-api.yaml`](./open-api.yaml) | [Open in Swagger Editor](https://editor.swagger.io/?url=https://raw.githubusercontent.com/openwebclient/openclient-security-plane/main/open-api.yaml) · [Open in Redoc](https://redocly.github.io/redoc/?url=https://raw.githubusercontent.com/openwebclient/openclient-security-plane/main/open-api.yaml) |
| **Streaming OTT Edge API** | Full app backend for `createStreamingOttBackendAdapter` (profiles, discovery, watchlist, history, ratings, live EPG, playback) | **30 routes** | [`ott-open-api.yaml`](./ott-open-api.yaml) | [Open in Swagger Editor](https://editor.swagger.io/?url=https://raw.githubusercontent.com/openwebclient/openclient-security-plane/main/ott-open-api.yaml) · [Open in Redoc](https://redocly.github.io/redoc/?url=https://raw.githubusercontent.com/openwebclient/openclient-security-plane/main/ott-open-api.yaml) |

### How the Two APIs Work Together (Plain-English Flow)

1. **Sign In (Phone/Browser or Smart TV):** The client either submits credentials (`POST /auth/v1/token`) or starts a 6-character TV activation code (`POST /v1/device-auth/start` → approve on phone → `POST /v1/device-auth/token`). Both return a short-lived **ES256 Bearer JWT (`<= 900s`)** signed by AWS KMS plus a rotating refresh token.
2. **Browse & Personalize:** The app calls the **OTT Edge API** (`/content/v2/discover/*`, `/accounts/v1/me/multiprofiles`, `/content/v2/discover/{watchlist,watch-history,custom-lists}`) with `Authorization: Bearer <jwt>` to render home rails, search, profiles, and continue-watching rows from DynamoDB.
3. **Start & Sustain Playback:** Before loading a video stream, the client calls `POST /v1/playback/authorize` (enforcing paywall, maturity, geo, and concurrent-stream leases) and `/playback/v2/{itemId}/play`, then sends periodic heartbeats (`/v1/playback/heartbeat` + `/playback/v2/{itemId}/heartbeat`) and releases the lease on exit (`DELETE /v1/playback/leases/{leaseId}`).
4. **Refresh Safely Without Accidental Logouts:** When a short-lived JWT expires (`401`), the client runs a **single-flight refresh** (`POST /v1/tokens/refresh` or `POST /auth/v1/token`). Only terminal `4xx` errors (excluding `408`/`429`) clear the session; transient `5xx`/`429` outages keep the user signed in.

### Security Control Plane Endpoints (`open-api.yaml` — 11 Routes)

| Group | Method & Path | Auth | Plain-English Purpose | Key Status Codes |
| :--- | :--- | :---: | :--- | :--- |
| **Health & Keys** | `GET /healthz` | Public | Liveness check for load balancers and smoke tests | `200` |
| **Health & Keys** | `GET /.well-known/jwks.json` | Public | Public EC P-256 keys (with `kid`) so clients/edges verify JWTs without secrets | `200` |
| **Device Auth** | `POST /v1/device-auth/start` | Public | Issue a short-lived TV device code + human-readable user activation code | `201`, `400` |
| **Device Auth** | `POST /v1/device-auth/approve` | Trusted Session | Approve or deny a pending TV activation code from a phone/browser | `200`, `404` |
| **Device Auth** | `POST /v1/device-auth/token` | Public | Poll/exchange an approved device code for an ES256 JWT + rotating refresh token | `200`, `403`, `428` |
| **Token Rotation** | `POST /v1/tokens/refresh` | Refresh Token | Rotate refresh token once; revokes entire family if a stolen old token is replayed | `200`, `401` |
| **Playback Leases** | `POST /v1/playback/authorize` | Bearer JWT | Enforce `BEX-*` gates + concurrent-stream lease and mint playback/CloudFront tokens | `200`, `401`, `403`, `429` |
| **Playback Leases** | `POST /v1/playback/heartbeat` | Bearer JWT | Extend TTL on an active playback stream lease while watching | `200`, `404` |
| **Playback Leases** | `DELETE /v1/playback/leases/{leaseId}` | Bearer JWT | Release a stream slot immediately when playback stops | `200` |
| **Partner Vault** | `PUT /v1/vault/tokens/{provider}` | Bearer JWT | KMS-encrypt and store a third-party OAuth token with proactive TTL refresh | `201` |
| **Partner Vault** | `GET /v1/vault/tokens/{provider}/status` | Bearer JWT | Check whether a partner account is linked without exposing plaintext secrets | `200` |

### Streaming OTT Edge Endpoints (`ott-open-api.yaml` — 30 Routes)

<details>
<summary><b>Expand Full 30-Route OTT Edge Endpoint Reference (Auth, Profiles, Discovery, User Data, Live EPG & Playback)</b></summary>

| Group | Method & Path | Auth | Plain-English Purpose |
| :--- | :--- | :---: | :--- |
| **Auth (3)** | `POST /auth/v1/device/code` | Public | Start QR/PIN device activation challenge |
| **Auth** | `POST /auth/v1/token` | Public | Mint or refresh ES256 Bearer JWT + refresh token (`password`, `device_code`, `refresh_token`) |
| **Auth** | `POST /auth/v1/revoke` | Bearer JWT | Revoke active access token before clearing local client state |
| **Profiles (5)** | `GET`, `POST /accounts/v1/me/multiprofiles` | Bearer JWT | List or create household viewer profiles in `OTT_USER#*` |
| **Profiles** | `PATCH`, `DELETE /accounts/v1/me/multiprofiles/{profileId}` | Bearer JWT | Rename/update maturity settings or remove a household profile |
| **Profiles** | `POST /accounts/v1/me/multiprofiles/{profileId}/activate` | Bearer JWT | Switch the active household profile |
| **Discovery & CMS (7)** | `GET /content/v2/discover/home_feed` | Optional JWT | Fetch hero banner, continue-watching rail, next-up, and curated rails |
| **Discovery & CMS** | `GET /content/v2/discover/browse` | Optional JWT | Filter, sort, and paginate catalog items by genre/category |
| **Discovery & CMS** | `GET /content/v2/discover/search` | Optional JWT | Full-text search across titles, descriptions, and genres |
| **Discovery & CMS** | `GET /content/v2/discover/similar_to/{itemId}` | Optional JWT | Retrieve related titles sharing genres with `{itemId}` |
| **Discovery & CMS** | `GET /content/v2/cms/objects/{itemId}` | Optional JWT | Retrieve full metadata for a single movie/series/episode |
| **Discovery & CMS** | `GET /content/v2/cms/series/{seriesId}/seasons` | Optional JWT | List seasons for a series |
| **Discovery & CMS** | `GET /content/v2/cms/seasons/{seasonId}/episodes` | Optional JWT | List episodes inside a season |
| **User Data (9)** | `GET`, `POST /content/v2/discover/watchlist` · `DELETE /content/v2/discover/watchlist/{itemId}` | Bearer JWT | Read, add, or remove items from the active profile's watchlist |
| **User Data** | `GET`, `DELETE /content/v2/discover/watch-history` | Bearer JWT | List or clear continue-watching history rows |
| **User Data** | `POST /content/v2/discover/playheads/{itemId}` | Bearer JWT | Mark an item fully watched or reset its playhead |
| **User Data** | `GET`, `POST /content/v2/discover/custom-lists` | Bearer JWT | Read or create custom user collections |
| **User Data** | `PUT /content-reviews/v2/user/rating/{itemId}` | Bearer JWT | Save a 1–5 star user rating |
| **Live & Offline (3)** | `GET /content/v2/live/channels` · `GET /content/v2/live/schedule` | Optional JWT | Fetch linear live channels and EPG schedule blocks |
| **Live & Offline** | `POST /offline/v1/downloads/{itemId}/entitlement` | Bearer JWT | Issue a time-bounded offline download entitlement token |
| **Playback (3)** | `GET /playback/v2/{itemId}/play` | Bearer JWT | Resolve stream manifest URL, tracks, and intro/recap skip markers |
| **Playback** | `POST /playback/v2/{itemId}/heartbeat` | Bearer JWT | Save current playback position (seconds) into DynamoDB |
| **Playback** | `DELETE /playback/v2/{itemId}/session` | Bearer JWT | Cleanly close the active playback session on stop |

</details>

### Error Semantics & Client Recovery Guide (RFC-003 §2.6)

| HTTP Status & Code | Plain-English Meaning | Expected Client Action |
| :--- | :--- | :--- |
| `401 TOKEN_REUSE_REVOKED` | A previously rotated refresh token was replayed (suspected theft); entire session family revoked. | Immediately clear local tokens and redirect to sign-in. |
| `401 UNAUTHORIZED` | Short-lived access JWT expired (`<= 900s`). | Trigger **single-flight refresh** once; clear session ONLY if refresh returns terminal `4xx` (not `408`/`429`/`5xx`). |
| `403 BEX-PREMIUM-REQUIRED` / `BEX-MATURED-CONTENT` / `BEX-GEO-LOCATION` | Expected business entitlement or regional restriction (not a server crash). | Show upgrade / maturity PIN / regional notice UI; do **not** retry or page on-call. |
| `409 CHECKSUM_CONFLICT` | Optimistic state-sync checksum drifted behind another editor/tab. | Re-fetch latest state, merge, and retry with updated checksum. |
| `429 BEX-STREAM-LIMIT-REACHED` | Household hit simultaneous active stream cap (or API throttle). | Show active-stream limit prompt; **never** retry token refreshes on `429`. |

---

## 5. Quick Start & Dual-Mode Verification

```bash
# Typecheck, strict RFC-001 §7.5 AST lint, build, and enforce 80/75/80 coverage + CDK IAM + OpenAPI parity + HTTP wire gates
npm run typecheck
npm run lint
npm run test:coverage:gate
npm run quality:check

# Start the zero-dependency local wire-protocol server on http://127.0.0.1:4190
npm run dev:server

# Run the exact same HTTP integration suite against a live deployed AWS stage
SECURITY_PLANE_LIVE_URL=https://api.example.com npm run test:wire

# Deploy to AWS (Free-Tier-friendly dev defaults: 7d logs, 7d KMS teardown, 4d DLQ, 0 NAT Gateways)
# Supply immutable GitHub owner/repo IDs; see CONTRIBUTING.md §4.C for dynamic resolution.
npx aws-cdk deploy -c stage=dev -c githubOwnerId="<GITHUB_OWNER_ID>" -c githubRepoId="<GITHUB_REPO_ID>"
```

---

## Where to Go Next

- **Status:** You have the zero-trust security architecture, IAM `LeadingKeys` design, and OpenAPI flow overview.
- **Next Logical Steps:** [**🎬 Sky-High IAM Matrix & Adversarial Walkthrough (`DEMO.md`) →**](./DEMO.md) &nbsp;·&nbsp; [**📜 OpenAPI 3.1 Contract →**](./open-api.yaml) &nbsp;·&nbsp; [**🧭 Codebase Tour →**](./CODEBASE_TOUR.md)
