<div align="center">

# OpenClient Security Plane

**Zero-trust AWS Serverless IAM, RFC 8628 device activation, OAuth 2.1 replay-protected token rotation, DynamoDB stream concurrency leases, KMS edge signing, and proactive TTL/SNS OAuth refresh.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![TypeScript Strict](https://img.shields.io/badge/TypeScript-Strict%20(0%20any)-3178C6.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![AWS CDK](https://img.shields.io/badge/AWS%20CDK-Least--Privilege%20IAM-FF9900.svg)](#3-least-privilege-iam-matrix)
[![Tests: 66 Passing](https://img.shields.io/badge/Tests-57%20Unit%20%2B%204%20CDK%20%2B%205%20Wire-22c55e.svg)](#4-quick-start--dual-mode-verification)
[![Coverage Gate](https://img.shields.io/badge/Coverage-99.8%25%20L%20%7C%2093.2%25%20B%20%7C%2099.1%25%20F-10b981.svg)](#4-quick-start--dual-mode-verification)

[<kbd>&nbsp;Codebase Tour&nbsp;</kbd>](./CODEBASE_TOUR.md) [<kbd>&nbsp;Demo & Walkthrough&nbsp;</kbd>](./DEMO.md) [<kbd>&nbsp;Security OpenAPI 3.1&nbsp;</kbd>](./open-api.yaml) [<kbd>&nbsp;OTT OpenAPI 3.1&nbsp;</kbd>](./ott-open-api.yaml) [<kbd>&nbsp;Security Policy&nbsp;</kbd>](./SECURITY.md) [<kbd>&nbsp;Contributing&nbsp;</kbd>](./CONTRIBUTING.md)

</div>

> [!TIP]
> **Zero cloud spend to verify locally or in CI:** `npm run test:coverage:gate` exercises 57 unit tests, 4 synthesized AWS CDK IAM policy assertions, and 5 live local HTTP wire-protocol tests against RFC-001 v2.2 `80% / 75% / 80%` merge-gate floors (`.github/workflows/pr-merge-gate.yml` + `.github/rulesets/main-branch-protection.json`).

<details>
<summary><b>Table of Contents</b></summary>

1. [Problems Solved & Requirements](#1-problems-solved--requirements)
2. [Architecture & AWS IAM Blast-Radius Model](#2-architecture--aws-iam-blast-radius-model)
3. [Least-Privilege IAM Matrix](#3-least-privilege-iam-matrix)
4. [Quick Start & Dual-Mode Verification](#4-quick-start--dual-mode-verification)

</details>

---

## 1. Problems Solved & Requirements

Browser, Smart TV, and game console media clients cannot solve five hard security and IAM boundaries on their own:

| Problem | Concrete Risk | Control-Plane Requirement | Enforcing Module |
| :--- | :--- | :--- | :--- |
| **P1 — Untrusted 10-Foot Devices & Replay Attacks** | Smart TVs/consoles cannot store OAuth secrets safely; stolen refresh tokens enable indefinite hijacking. | **RFC 8628 Device Activation + OAuth 2.1 Refresh Rotation** storing SHA-256 hashes and revoking the entire `familyId` on replay (`TOKEN_REUSE_REVOKED`). | [`deviceAuthService.ts`](./src/services/deviceAuthService.ts) |
| **P2 — Bypassable Client Policy & Concurrency Gates** | Client-side paywall, geo, maturity, and simultaneous-stream checks are trivially bypassed in DevTools. | **Authoritative DynamoDB TTL Concurrency Leases + `BEX-*` Gates** (`BEX-STREAM-LIMIT-REACHED`, `BEX-PREMIUM-REQUIRED`, `BEX-MATURED-CONTENT`, `BEX-GEO-LOCATION`). | [`playbackLeaseService.ts`](./src/services/playbackLeaseService.ts) |
| **P3 — Shareable Edge Assets & Exposed Signing Keys** | Static manifests/thumbnails can be hotlinked; keeping private JWT/CloudFront keys in Lambda env vars expands breach impact. | **KMS Asymmetric `kms:Sign` (`ECC_NIST_P256`)** minting short-lived playback/DRM JWTs + CloudFront Signed Cookies while exposing public `/.well-known/jwks.json`. | [`kmsSigner.ts`](./src/crypto/kmsSigner.ts), [`tokenUtils.ts`](./src/crypto/tokenUtils.ts) |
| **P4 — Over-Privileged Serverless IAM & Static CI Keys** | Shared `dynamodb:*` / `Resource: "*"` Lambda roles and static `AWS_ACCESS_KEY_ID` CI secrets turn one bug into full account compromise. | **Per-Function Least-Privilege IAM + `dynamodb:LeadingKeys` ABAC + GitHub OIDC Permission Boundary** verified automatically by CDK IAM assertions. | [`securityPlaneStack.ts`](./infra/securityPlaneStack.ts), [`cdkIamAssertions.test.mjs`](./tests/cdkIamAssertions.test.mjs) |
| **P5 — Stale Partner OAuth Tokens & Audit Leakage** | External OAuth tokens expire offline or leak into error logs; hot-path refresh adds latency and crashes on `429`/corrupt grants. | **KMS Envelope Encryption + Proactive TTL -> Stream -> SNS Refresh** with bounded retries, zero `429` retry, corrupt-token deletion, and recursive audit redaction. | [`oauthVaultService.ts`](./src/services/oauthVaultService.ts), [`ttlRefreshController.ts`](./src/controllers/streamEvents/ttlRefreshController.ts) |

---

## 2. Architecture & AWS IAM Blast-Radius Model

```mermaid
flowchart LR
    CLIENT["Browser / Smart TV / Console Client"] --> APIGW["API Gateway / Local Wire Server"]
    APIGW --> MW["Middleware DI (injectDependencies -> errorEnvelopeMiddleware)"]
    MW --> C1["DeviceAuthFn (RFC 8628 + OAuth 2.1)"]
    MW --> C2["PlaybackLeaseFn (BEX-* + Leases + Edge Signer)"]
    MW --> C3["OAuthVaultApiFn (KMS Vault Write/Status)"]
    C1 -->|"LeadingKeys: DEVICE# / TOKEN#"| DDB["DynamoDB Single-Table (TTL + Stream + PITR)"]
    C2 -->|"LeadingKeys: LEASE#"| DDB
    C3 -->|"LeadingKeys: VAULT#"| DDB
    C1 -->|"kms:Sign Only"| KMS1["KMS Asymmetric Signing Key (P-256)"]
    C2 -->|"kms:Sign + kms:Verify"| KMS1
    C3 -->|"kms:Encrypt Only"| KMS2["KMS Symmetric Vault Key (Rotated)"]
    DDB -.->|"TTL Expiry -> Stream"| SNS["SNS OAuthRefreshTopic"]
    SNS --> W1["OAuthRefreshWorkerFn (Encrypt/Decrypt + Remediate)"]
    W1 -->|"LeadingKeys: VAULT#"| DDB
    W1 --> KMS2
```

> [!IMPORTANT]
> **Zero Private Keys in Runtime Memory:** JWTs and CloudFront policies are signed via AWS KMS asymmetric `kms:Sign` in production; the symmetric `OAuthVaultEncryptionKey` is completely isolated from authentication and playback Lambdas.

---

## 3. Least-Privilege IAM Matrix

| Role | DynamoDB `LeadingKeys` Scope | KMS Permissions | Explicitly Forbidden |
| :--- | :--- | :--- | :--- |
| **`DeviceAuthRole`** | `DEVICE#*`, `USERCODE#*`, `TOKEN#*` | `kms:Sign`, `kms:GetPublicKey` on `SigningKey` | Zero access to `LEASE#*`, `VAULT#*`, or `VaultKey` |
| **`PlaybackLeaseRole`** | `LEASE#*` | `kms:Sign`, `kms:Verify`, `kms:GetPublicKey` on `SigningKey` | Zero `kms:Decrypt`; zero access to `TOKEN#*` or `VAULT#*` |
| **`OAuthVaultRole`** | `VAULT#*` | `kms:Encrypt` on `VaultEncryptionKey` | Zero `kms:Decrypt`; zero `kms:Sign` |
| **`OAuthRefreshWorkerRole`** | `VAULT#*` | `kms:Encrypt`, `kms:Decrypt` on `VaultEncryptionKey` + `sns:Publish` | Zero `kms:Sign`; zero access to `DEVICE#*`, `TOKEN#*`, `LEASE#*` |
| **`GitHubOidcDeployRole`** | None (CloudFormation scoped stack prefix) | None | Locked to `repo:<org>/<repo>:ref:refs/heads/<branch>` + mandatory IAM **Permission Boundary** |

---

## 4. Quick Start & Dual-Mode Verification

```bash
# Typecheck, strict RFC-001 §7.5 AST lint, build, and enforce 80/75/80 coverage + CDK IAM + HTTP wire gates (66 tests)
npm run typecheck
npm run lint
npm run test:coverage:gate
npm run quality:check

# Start the zero-dependency local wire-protocol server on http://127.0.0.1:4190
npm run dev:server

# Run the exact same HTTP integration suite against a live deployed AWS stage
SECURITY_PLANE_LIVE_URL=https://api.example.com npm run test:wire
```
