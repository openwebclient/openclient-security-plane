<div align="center">

# Reference — OpenAPI, Configuration & IAM Capability Contracts

**Exact HTTP contracts, environment configuration, and least-privilege IAM role boundaries for `openclient-security-plane`.**

[![OpenAPI 3.1](https://img.shields.io/badge/Contract-OpenAPI%203.1-0ea5e9.svg)](../../open-api.yaml)
[![IAM Verified](https://img.shields.io/badge/IAM-CDK%20Assertions-22c55e.svg)](#isolated-lambda-iam-roles)

**Jump to:** &nbsp; [**← Docs Hub**](../README.md) &nbsp;·&nbsp; [**API Endpoints →**](#api-contracts) &nbsp;·&nbsp; [**Isolated IAM Roles →**](#isolated-lambda-iam-roles) &nbsp;·&nbsp; [**Where to Go Next →**](#where-to-go-next)

</div>

---

## API Contracts

- **Core Zero-Trust Auth Spec:** [`open-api.yaml`](../../open-api.yaml) — `/healthz`, `/.well-known/jwks.json`, RFC 8628 device activation, OAuth 2.1 token rotation with SHA-256 family replay revocation, `BEX-*` playback leases, and OAuth vault endpoints.
- **OTT Edge Spec:** [`ott-open-api.yaml`](../../ott-open-api.yaml) — Edge cookie and media entitlement contracts.
- **Dual-Mode Test Endpoint Override:** Local wire server runs by default (`npm run test:wire`); live AWS `us-east-1` smoke verification is showcased interactively at [bradleyawodu.com/systems ↗](https://bradleyawodu.com/systems).

## Isolated Lambda IAM Roles

| Role ([`infra/roleFactory.ts`](../../infra/roleFactory.ts)) | Allowed Actions | Partition / Key Boundary |
| :--- | :--- | :--- |
| **JWKS / Auth Signer** | `kms:Sign`, `kms:GetPublicKey`, scoped DynamoDB | Asymmetric `ECC_NIST_P256` KMS key + `dynamodb:LeadingKeys` |
| **Playback Lease Service** | Scoped DynamoDB TTL read/write | `dynamodb:LeadingKeys` tenant/user partition lock |
| **OAuth Vault & TTL Refresh** | `kms:Encrypt`/`Decrypt`, DynamoDB Stream/SNS | Dedicated symmetric vault KMS key (isolated from JWT signing key) |
| **GitHub OIDC Deploy Role** | Scoped CDK deploy | Enforced IAM Permission Boundary ([`infra/oidcDeployRole.ts`](../../infra/oidcDeployRole.ts)) |

---

## Where to Go Next

- **Status:** You have the API and IAM contract reference.
- **Next Logical Steps:** [**🏛️ Architecture & Domain Model →**](../explanation/architecture-and-domain-model.md) &nbsp;·&nbsp; [**🧪 Local Wire Lab →**](../tutorials/01-local-wire-server-and-device-auth-lab.md) &nbsp;·&nbsp; [**← Docs Hub**](../README.md)
