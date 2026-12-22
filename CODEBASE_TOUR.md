<div align="center">

# Codebase Tour — `openclient-security-plane`

**10-minute guided map: RFC-001 Middleware-DI serverless API, zero-private-key KMS signing, OAuth 2.1 replay protection, DynamoDB leases, and least-privilege AWS CDK IAM.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Live Showcase](https://img.shields.io/badge/Live-JWKS%20Showcase%20↗-22c55e.svg)](https://bradleyawodu.com/systems)

**Jump to:** &nbsp; [**← Root README**](./README.md) &nbsp;·&nbsp; [**📚 Docs Hub →**](./docs/README.md) &nbsp;·&nbsp; [**🤖 AI Playbook →**](./docs/how-to/ai-assisted-development.md) &nbsp;·&nbsp; [**🔐 OpenAPI 3.1 →**](./open-api.yaml) &nbsp;·&nbsp; [**🎬 Demo →**](./DEMO.md)

</div>

---

## 1. Read These 5 Load-Bearing Files in Order

| Step | File | What to Look For |
| :-: | :--- | :--- |
| **1** | [`open-api.yaml`](./open-api.yaml) | Complete HTTP contract across JWKS, device auth, token rotation, playback leases, and OAuth vault |
| **2** | [`src/services/index.ts`](./src/services/index.ts) | Single `createServices(config)` DI composition root with fail-fast validation & audit redaction |
| **3** | [`src/services/deviceAuthService.ts`](./src/services/deviceAuthService.ts) | RFC 8628 QR activation + OAuth 2.1 SHA-256 refresh rotation & family replay revocation |
| **4** | [`src/services/playbackLeaseService.ts`](./src/services/playbackLeaseService.ts) | Server-authoritative `BEX-*` policy gates, DynamoDB TTL leases, and signed edge cookies |
| **5** | [`infra/roleFactory.ts`](./infra/roleFactory.ts) | Per-Lambda least-privilege IAM roles (`dynamodb:LeadingKeys` + split KMS keys, zero wildcards) |

---

## 2. Where Do I Edit?

- **Add a new API endpoint:** Document it in [`open-api.yaml`](./open-api.yaml), add a thin controller in [`src/controllers/apis/`](./src/controllers/apis/), wire [`src/router/index.ts`](./src/router/index.ts), scope IAM in [`infra/roleFactory.ts`](./infra/roleFactory.ts), and run `npm run test:coverage:gate`.
- **Add an IAM guardrail:** Assert it in [`tests/cdkIamAssertions.test.ts`](./tests/cdkIamAssertions.test.ts).

---

## Where to Go Next

- **Status:** You have the complete security-plane file spine.
- **Next Logical Steps:** [**🏛️ Architecture & Domain Model →**](./docs/explanation/architecture-and-domain-model.md) &nbsp;·&nbsp; [**🧪 Local Wire Lab →**](./docs/tutorials/01-local-wire-server-and-device-auth-lab.md) &nbsp;·&nbsp; [**📚 Docs Hub →**](./docs/README.md)
