<div align="center">

# Explanation — Zero-Trust Security Plane Architecture & Domain Model

**Why `openclient-security-plane` separates signing keys, vault encryption keys, and per-Lambda `dynamodb:LeadingKeys` roles behind an RFC-001 Middleware-DI pipeline.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../../LICENSE)
[![Runtime: Node 24 ARM64](https://img.shields.io/badge/Runtime-Node%2024%20ARM64-22c55e.svg)](#four-layer-middleware-di-pipeline)

**Jump to:** &nbsp; [**← Docs Hub**](../README.md) &nbsp;·&nbsp; [**4-Layer Pipeline →**](#four-layer-middleware-di-pipeline) &nbsp;·&nbsp; [**Blast-Radius Isolation →**](#blast-radius-and-denial-of-wallet-bounds) &nbsp;·&nbsp; [**Where to Go Next →**](#where-to-go-next)

</div>

---

## Four-Layer Middleware-DI Pipeline

```mermaid
flowchart TD
    R["Router (src/router/index.ts)"]
    M["Middleware DI Pipeline (src/middleware/pipeline.ts)"]
    C["Thin Controllers (src/controllers/apis + streamEvents)"]
    S["Domain Services (deviceAuth, playbackLease, oauthVault)"]
    P["Crypto & Storage Ports (KmsCryptoProvider + DynamoDB)"]

    R --> M --> C --> S --> P
```

Every Lambda handler and local wire-server route shares one composition root (`createServices(config)` in `src/services/index.ts`). Swapping AWS KMS/DynamoDB for in-memory test adapters requires zero changes to controllers or business logic.

## Blast-Radius and Denial-of-Wallet Bounds

- **Zero Private Keys in App Memory:** JWTs sign via AWS KMS `ECC_NIST_P256` (`kms:Sign`), so even a compromised container cannot exfiltrate signing keys.
- **OAuth 2.1 Replay Revocation:** Refresh tokens store SHA-256 hashes bound to a token family; replaying any rotated token immediately revokes the entire family.
- **Denial-of-Wallet Bounds (`RFC-003`):** DynamoDB TTL auto-expires leases and activation codes, zero NAT Gateways are provisioned, and AWS CDK assertions lock least-privilege roles in CI.

---

## Where to Go Next

- **Status:** You understand the zero-trust pipeline and blast-radius boundaries.
- **Next Logical Steps:** [**🧭 Codebase Tour →**](../../CODEBASE_TOUR.md) &nbsp;·&nbsp; [**📐 OpenAPI & IAM Contracts →**](../reference/openapi-and-iam-capability-contracts.md) &nbsp;·&nbsp; [**← Docs Hub**](../README.md)
