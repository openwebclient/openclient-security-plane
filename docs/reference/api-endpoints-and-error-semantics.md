<div align="center">

# Reference — 41-Route API Endpoints & Client Recovery Semantics

**Complete endpoint tables for `open-api.yaml` (11 Security Control Plane routes) and `ott-open-api.yaml` (30 OTT Edge routes), plus RFC-003 §2.6 error-recovery rules.**

[![Back to README](https://img.shields.io/badge/Docs-README-0ea5e9.svg)](../../README.md)
[![Reference Home](https://img.shields.io/badge/Diataxis-Reference-6366f1.svg)](./README.md)
[![OpenAPI 3.1](https://img.shields.io/badge/OpenAPI%203.1-41%20Verified%20Routes-10b981.svg)](../../open-api.yaml)

**Jump to:** &nbsp; [**← Root README**](../../README.md) &nbsp;·&nbsp; [**1. Security Control Plane (11) →**](#1-security-control-plane-endpoints-open-apiyaml--11-routes) &nbsp;·&nbsp; [**2. OTT Edge API (30) →**](#2-streaming-ott-edge-endpoints-ott-open-apiyaml--30-routes) &nbsp;·&nbsp; [**3. Error Recovery →**](#3-error-semantics--client-recovery-guide-rfc-003-26)

</div>

---

## 1. Security Control Plane Endpoints (`open-api.yaml` — 11 Routes)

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

---

## 2. Streaming OTT Edge Endpoints (`ott-open-api.yaml` — 30 Routes)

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

---

## 3. Error Semantics & Client Recovery Guide (RFC-003 §2.6)

| HTTP Status & Code | Plain-English Meaning | Expected Client Action |
| :--- | :--- | :--- |
| `401 TOKEN_REUSE_REVOKED` | A previously rotated refresh token was replayed (suspected theft); entire session family revoked. | Immediately clear local tokens and redirect to sign-in. |
| `401 UNAUTHORIZED` | Short-lived access JWT expired (`<= 900s`). | Trigger **single-flight refresh** once; clear session ONLY if refresh returns terminal `4xx` (not `408`/`429`/`5xx`). |
| `403 BEX-PREMIUM-REQUIRED` / `BEX-MATURED-CONTENT` / `BEX-GEO-LOCATION` | Expected business entitlement or regional restriction (not a server crash). | Show upgrade / maturity PIN / regional notice UI; do **not** retry or page on-call. |
| `409 CHECKSUM_CONFLICT` | Optimistic state-sync checksum drifted behind another editor/tab. | Re-fetch latest state, merge, and retry with updated checksum. |
| `429 BEX-STREAM-LIMIT-REACHED` | Household hit simultaneous active stream cap (or API throttle). | Show active-stream limit prompt; **never** retry token refreshes on `429`. |

---

## Where to Go Next

- **Status:** You have the full 41-route endpoint reference and client error-recovery semantics.
- **Next Logical Steps:** [**← Root README**](../../README.md) &nbsp;·&nbsp; [**🔐 OpenAPI & IAM Contracts →**](./openapi-and-iam-capability-contracts.md) &nbsp;·&nbsp; [**🎬 Boundary Proof Demo →**](../../DEMO.md)
