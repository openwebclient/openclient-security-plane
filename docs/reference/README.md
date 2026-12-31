<div align="center">

# Reference — OpenClient Security Plane

**Authoritative OpenAPI 3.1 endpoint tables, `BEX-*` client recovery semantics, and least-privilege IAM / KMS boundaries.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../../LICENSE)
[![Diataxis: Reference](https://img.shields.io/badge/Diataxis-Reference-6366f1.svg)](../README.md)

**Jump to:** &nbsp; [**← Docs Hub**](../README.md) &nbsp;·&nbsp; [**🔐 OpenAPI & IAM Contracts →**](./openapi-and-iam-capability-contracts.md) &nbsp;·&nbsp; [**📜 Endpoints & Error Semantics →**](./api-endpoints-and-error-semantics.md) &nbsp;·&nbsp; [**📄 Security OpenAPI YAML →**](../../open-api.yaml)

</div>

---

## Reference Contracts & Catalogs

| Document | Scope |
| :--- | :--- |
| [**OpenAPI, Config & IAM Capability Contracts**](./openapi-and-iam-capability-contracts.md) | Core OpenAPI 3.1 contract links, dual-mode endpoint override, and per-Lambda `dynamodb:LeadingKeys` + KMS role boundaries |
| [**41-Route API Endpoints & Client Recovery Semantics**](./api-endpoints-and-error-semantics.md) | Full 11-route Security Control Plane + 30-route OTT Edge endpoint tables and RFC-003 §2.6 `401`/`403`/`409`/`429` error handling |
| [**Local Ingestion Acceptance & Dev Stack**](./ingest-local-acceptance.md) | MinIO + LocalStack + ffmpeg Docker Compose stack, corpus generator, golden-file parity, idempotency, DLQ recovery, and `< 3x` realtime benchmark |
| [**Security Control Plane OpenAPI (`open-api.yaml`)**](../../open-api.yaml) | Machine-readable OpenAPI 3.1 specification (11 routes) |
| [**OTT Edge OpenAPI (`ott-open-api.yaml`)**](../../ott-open-api.yaml) | Machine-readable OpenAPI 3.1 specification (30 routes) |
| [**Machine Index (`llms.txt`)**](../../llms.txt) | Compact repository index for AI assistants and automated tooling |

---

## Where to Go Next

- **Status:** You have the complete Reference index for `openclient-security-plane`.
- **Next Logical Steps:** [**📜 Endpoints & Error Semantics →**](./api-endpoints-and-error-semantics.md) &nbsp;·&nbsp; [**🏛️ Explanation & Domain Model →**](../explanation/README.md) &nbsp;·&nbsp; [**← Docs Hub**](../README.md)
