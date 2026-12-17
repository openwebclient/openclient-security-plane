<div align="center">

# OpenClient Security Plane — Walkthrough & Boundary Proof Demo

**Sky-High IAM Control-Plane Baseline → Per-Role `dynamodb:LeadingKeys` Isolation → Active Adversarial Boundary Probes (`RFC 8628`, `OAuth 2.1`, `BEX-*`, Split KMS, CDK IAM Assertions).**

![License: MIT](https://img.shields.io/badge/License-MIT-22c55e.svg)
![IAM: Zero Wildcards](https://img.shields.io/badge/IAM-Zero%20Wildcards-FF9900.svg)
![Tests: 66 Passing](https://img.shields.io/badge/Tests-66%2F66%20Passing-22c55e.svg)

**Jump to:** &nbsp; [**🏠 Back to README →**](./README.md) &nbsp;·&nbsp; [**☁️ Sky-High IAM Matrix →**](#1-sky-high-control-plane-baseline-all-roles-partitions--keys) &nbsp;·&nbsp; [**🛡 Boundary Probes →**](#2-active-adversarial-boundary-probes-allow-vs-deny) &nbsp;·&nbsp; [**📜 OpenAPI 3.1 Contract →**](./open-api.yaml)

</div>

---

> **Plain-Language Key Terms:**
> - **IAM `dynamodb:LeadingKeys` ABAC (Attribute-Based Access Control):** AWS locks each Lambda function's IAM role to specific DynamoDB primary-key prefixes (e.g., `LEASE#*`). Even if a developer ships a buggy query, AWS rejects cross-partition reads with `HTTP 403 AccessDeniedException` before application code ever sees neighboring data.
> - **Blast-Radius Isolation:** Designing permissions so compromising one endpoint (e.g., playback leases) cannot read or forge secrets owned by another (e.g., OAuth partner vault tokens or KMS signing keys).

## 1. Sky-High Control-Plane Baseline (All Roles, Partitions & Keys)

Before testing individual endpoints, inspect the **full shared single-table & KMS inventory from a Super-Admin perspective**. Every service shares one low-cost DynamoDB table, yet AWS IAM physically partitions every role into its own locked drawer:

| Lambda IAM Role | Allowed DynamoDB `LeadingKeys` Prefix | Blocked Partitions (Enforced by AWS IAM `403`) | Allowed KMS Key & Action | Plain-Language Blast Radius if Compromised |
| :--- | :--- | :--- | :--- | :--- |
| **`DeviceAuthRole`** | `DEVICE#*`, `TOKEN#*` | `LEASE#*`, `VAULT#*`, `OTT_*` | `SigningKey` (`kms:Sign` only) | Cannot read partner OAuth vault ciphertexts or manipulate active playback leases. |
| **`PlaybackLeaseRole`** | `LEASE#*` | `DEVICE#*`, `TOKEN#*`, `VAULT#*`, `OTT_*` | `SigningKey` (`kms:Sign` only) | Cannot issue refresh tokens, decrypt partner credentials, or alter catalog data. |
| **`OttEdgeRole`** | `OTT_CATALOG#*`, `OTT_USER#*` | `DEVICE#*`, `TOKEN#*`, `LEASE#*`, `VAULT#*` | `SigningKey` (`kms:Sign` only) | Cannot touch auth token families or encrypted partner vault rows. |
| **`OAuthVaultRole`** | `VAULT#*` | `DEVICE#*`, `TOKEN#*`, `LEASE#*`, `OTT_*` | `VaultKey` (`kms:Encrypt` only) | Write-only encryption path — cannot even decrypt stored vault tokens or sign JWTs. |
| **`OAuthRefreshWorkerRole`** | `VAULT#*` | `DEVICE#*`, `TOKEN#*`, `LEASE#*`, `OTT_*` | `VaultKey` (`kms:Encrypt`, `kms:Decrypt`) | Isolated async worker — cannot sign user/playback JWTs or read device auth tables. |

**Why this beats naive app-layer filtering:**
- **Without `LeadingKeys` ABAC:** One shared role with `dynamodb:*` + `Resource: "*"` means a single missing `WHERE` clause or SSRF bug exposes every user's refresh hashes, partner OAuth tokens, and signing secrets at once.
- **With `LeadingKeys` + Split KMS:** `test:cdk` parses the synthesized CloudFormation template on every PR and **fails the build** if any role contains `*` actions, `*` resources, overlapping KMS keys, or missing `ForAllValues:StringLike` `dynamodb:LeadingKeys` conditions.

---

## 2. Active Adversarial Boundary Probes (`ALLOW` vs. `DENY`)

Start the zero-dependency local wire-protocol server (`$0` AWS spend):

```bash
npm run dev:server
```

| Probe Scenario | Caller / Scope | Target Action | Expected Verdict & Status | Enforcement Layer & Evaluated Rule |
| :--- | :--- | :--- | :--- | :--- |
| **A. Happy Path — Smart TV QR Login** | TV + Phone (`RFC 8628`) | `POST /v1/device-auth/{start,approve,token}` | `ALLOW (200 OK)` | Single-use TTL code + `SigningKey` (`ES256` JWT, `<= 900s` TTL) + generation-1 refresh token |
| **B. Adversarial — Refresh-Token Replay** | Stolen Gen-1 Token | `POST /v1/tokens/refresh` after Gen-2 rotation | `DENY (401 TOKEN_REUSE_REVOKED)` | OAuth 2.1 replay detector revokes entire `familyId` + emits redacted `HIGH` audit record |
| **C. Adversarial — Concurrent Stream Limit** | TV-2 while TV-1 active | `POST /v1/playback/authorize` (1-stream tier) | `DENY (429 BEX-STREAM-LIMIT-REACHED)` | Authoritative DynamoDB TTL lease counter blocks TV-2 until TV-1 releases lease |
| **D. Adversarial — Cross-Partition IAM Audit** | `PlaybackLeaseRole` | Synthesized CDK policy check against `VAULT#*` | `DENY (CDK Assertion Pass)` | `ForAllValues:StringLike: { "dynamodb:LeadingKeys": ["LEASE#*"] }` rejects `VAULT#*` |
| **E. Adversarial — Oversized / Malformed Wire Input** | Untrusted Client | `> 64 KB` body or invalid JSON | `DENY (413 / 400)` | HTTP gateway framing guard rejects payload before hitting service logic |

### Quick Interactive `curl` Walkthrough

1. Verify public JWKS signing keys (`/.well-known/jwks.json`):
```bash
curl -s http://127.0.0.1:4190/.well-known/jwks.json
```
2. Run **Happy Path A**: start device activation (`POST /v1/device-auth/start`), approve (`POST /v1/device-auth/approve`), and exchange (`POST /v1/device-auth/token`) to obtain an `ES256` JWT and generation-1 rotating refresh token.
3. Run **Adversarial Probe B (Replay Attack)**: rotate once (`POST /v1/tokens/refresh` → `generation: 2`), then replay the old generation-1 token → observe `401 TOKEN_REUSE_REVOKED` and verify even generation-2 is now revoked across the entire `familyId`.
4. Run **Adversarial Probe C (Concurrent Stream Gate)**: authorize TV-1 (`POST /v1/playback/authorize`), attempt TV-2 simultaneously → observe `429 BEX-STREAM-LIMIT-REACHED`, then release TV-1 (`DELETE /v1/playback/leases/<leaseId>?userId=<userId>`) and confirm TV-2 succeeds.

---

## 3. Automated Full-Suite Verification (`$0` AWS Spend)

```bash
npm run typecheck
npm run lint
npm run test:coverage:gate
npm run quality:check
npm run rfc:score
```

- **`test:unit` (57/57 PASS):** RFC 8628 activation, OAuth 2.1 replay family revocation, `BEX-*` entitlement gates, concurrent lease lifecycle, DynamoDB conditional/TTL persistence, KMS envelope encryption, `429` no-retry, corrupt-token remediation, and recursive PII/secret audit redaction.
- **`test:cdk` (4/4 PASS):** Synthesizes CloudFormation and asserts zero wildcard `*` IAM actions/resources, strict per-function `dynamodb:LeadingKeys` isolation, split KMS signing vs. vault keys, and GitHub OIDC `sub` + Permission Boundary constraints.
- **`test:wire` (5/5 PASS):** Exercises the full HTTP wire protocol + malformed JSON, `> 64 KB` rejection, and `404` framing guards (supports `SECURITY_PLANE_LIVE_URL` override for live AWS stages).
- **`test:coverage:gate` (PASS):** Exceeds the `80% / 75% / 80%` merge-gate safety floor with zero `autoUpdate: true` drift.

---

## Where to Go Next

- **Status:** **End of Security Plane Walkthrough** — you now have the Sky-High IAM `LeadingKeys` matrix, adversarial `curl` boundary probes, and `$0` local verification commands.
- **Next Logical Steps:** [**🏠 Back to Security Plane README →**](./README.md) &nbsp;·&nbsp; [**📜 OpenAPI 3.1 Contract →**](./open-api.yaml) &nbsp;·&nbsp; [**🧭 Codebase Tour →**](./CODEBASE_TOUR.md)
