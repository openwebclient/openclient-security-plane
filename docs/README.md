<div align="center">

# OpenClient Security Plane — Documentation Hub (Diataxis)

**Serverless AWS Node.js 24 ARM64 zero-trust auth plane: KMS ES256 JWKS signing, RFC 8628 device activation, OAuth 2.1 replay revocation, and `dynamodb:LeadingKeys` ABAC.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Live Showcase](https://img.shields.io/badge/Live-JWKS%20Showcase%20↗-22c55e.svg)](https://bradleyawodu.com/systems)
[![Diataxis](https://img.shields.io/badge/Docs-Diataxis%204--Quadrant-0ea5e9.svg)](#the-4-diataxis-quadrants)

**Jump to:** &nbsp; [**← Root README**](../README.md) &nbsp;·&nbsp; [**🧭 Codebase Tour →**](../CODEBASE_TOUR.md) &nbsp;·&nbsp; [**🤖 AI Playbook →**](./how-to/ai-assisted-development.md) &nbsp;·&nbsp; [**🧪 Wire Lab →**](./tutorials/01-local-wire-server-and-device-auth-lab.md) &nbsp;·&nbsp; [**🏛️ Domain Model →**](./explanation/architecture-and-domain-model.md) &nbsp;·&nbsp; [**⚡ Agent Setup →**](./agent-setup.md)

</div>

---

## Guided Reading Tracks

### Track A — Deep Zero-Trust & IAM Mastery (45 Min)
1. [**Codebase Tour (`CODEBASE_TOUR.md`) →**](../CODEBASE_TOUR.md) — Read the 5 load-bearing files (`open-api.yaml`, `services`, `deviceAuthService`, `playbackLeaseService`, `roleFactory`).
2. [**Architecture & Domain Model →**](./explanation/architecture-and-domain-model.md) — 4-layer Middleware-DI pipeline, split KMS keys, and blast-radius IAM.
3. [**OpenAPI & IAM Capability Contracts →**](./reference/openapi-and-iam-capability-contracts.md) — Endpoint map, config schema, and 4 isolated Lambda IAM roles.
4. [**Hands-On Lab: Local Wire Server & Device Auth →**](./tutorials/01-local-wire-server-and-device-auth-lab.md) — Run zero-AWS local JWKS, QR activation, replay revocation, and CDK IAM assertions.

### Track B — Rapid Contributor & AI Onboarding (15 Min)
1. [**Agent Setup (`agent-setup.md`) →**](./agent-setup.md) · [**AI Operator Playbook →**](./how-to/ai-assisted-development.md)
2. [**Testing & CI Guide →**](./how-to/testing-and-ci.md) · [**Hands-On Wire Lab →**](./tutorials/01-local-wire-server-and-device-auth-lab.md) · [**Contributing Guide →**](../CONTRIBUTING.md)

---

## The 4 Diataxis Quadrants

| Quadrant | Landing Page | Guides |
| :--- | :--- | :--- |
| **Tutorials** | [**Tutorials Home →**](./tutorials/README.md) | [**01 — Local Wire Server & Device Auth Lab**](./tutorials/01-local-wire-server-and-device-auth-lab.md) · [**Visual Demo (`DEMO.md`)**](../DEMO.md) |
| **How-To Guides** | [**How-To Home →**](./how-to/README.md) | [**Testing & CI Guide**](./how-to/testing-and-ci.md) · [**AI Operator Playbook**](./how-to/ai-assisted-development.md) · [**Agent Setup (`agent-setup.md`)**](./agent-setup.md) |
| **Reference** | [**Reference Home →**](./reference/README.md) | [**OpenAPI & IAM Capability Contracts**](./reference/openapi-and-iam-capability-contracts.md) · [**41-Route Endpoints & Error Semantics**](./reference/api-endpoints-and-error-semantics.md) · [**Security OpenAPI 3.1**](../open-api.yaml) · [**OTT Edge OpenAPI**](../ott-open-api.yaml) · [**Machine Index (`llms.txt`)**](../llms.txt) |
| **Explanation** | [**Explanation Home →**](./explanation/README.md) | [**Architecture & Zero-Trust Domain Model**](./explanation/architecture-and-domain-model.md) |

---

## Where to Go Next

- **Status:** You have the complete Diataxis map for `openclient-security-plane`.
- **Next Logical Steps:** [**🧭 Codebase Tour →**](../CODEBASE_TOUR.md) &nbsp;·&nbsp; [**🧪 Local Wire Lab →**](./tutorials/01-local-wire-server-and-device-auth-lab.md) &nbsp;·&nbsp; [**🌐 Live Showcase ↗**](https://bradleyawodu.com/systems)
