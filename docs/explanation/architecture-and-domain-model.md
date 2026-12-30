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

## CS, Algorithmic & Systems-Design Foundations

`openclient-security-plane` grounds its zero-trust boundaries in cryptographic and bounded-state primitives:

- **SHA-256 Refresh-Token Family Revocation (`src/services/deviceAuthService.ts`):** Models OAuth 2.1 token rotation as a hash-chained state machine; stores only SHA-256 digests (`O(1)` lookup) and revokes the entire token family immediately if any rotated token is replayed.
- **TTL-Bounded Concurrency Leases (`src/services/playbackLeaseService.ts`):** Enforces bounded concurrent-stream invariants using DynamoDB conditional writes and automatic Time-To-Live (TTL) expiry, guaranteeing self-healing lease cleanup without background sweepers.
- **Asymmetric Hardware-Backed Signing (`src/crypto/kmsSigner.ts` & JWKS):** Delegates ES256 (`ECC_NIST_P256`) signing to AWS KMS (`kms:Sign`) and exposes public keys via JWKS so stateless verifiers validate tokens in `O(1)` without holding private key material.
- **RFC-8628 Device Authorization Broker (`#89`):** Planned OAuth 2.0 Device Authorization Grant broker extending the middleware-DI pipeline to TV and console second-screen pairing with bounded polling intervals.

---

## Where to Go Next

- **Status:** You understand the zero-trust pipeline and blast-radius boundaries.
- **Next Logical Steps:** [**🧭 Codebase Tour →**](../../CODEBASE_TOUR.md) &nbsp;·&nbsp; [**📐 OpenAPI & IAM Contracts →**](../reference/openapi-and-iam-capability-contracts.md) &nbsp;·&nbsp; [**← Docs Hub**](../README.md)
