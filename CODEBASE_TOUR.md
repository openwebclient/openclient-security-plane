<div align="center">

# Codebase Tour — `openclient-security-plane`

**10-minute guided map for new engineers: RFC-001 §6.6 Middleware-DI serverless API, zero-private-key KMS signing, OAuth 2.1 replay protection, DynamoDB leases, and least-privilege AWS CDK IAM.**

[<kbd>&nbsp;Back to README&nbsp;</kbd>](./README.md) [<kbd>&nbsp;OpenAPI 3.1 Contract&nbsp;</kbd>](./open-api.yaml) [<kbd>&nbsp;Demo&nbsp;</kbd>](./DEMO.md)

</div>

---

## 1. The 60-Second Mental Model

1. **Four-layer serverless pipeline:** `Router` ([`src/router/index.ts`](./src/router/index.ts)) -> `Middleware DI` ([`src/middleware/pipeline.ts`](./src/middleware/pipeline.ts)) -> `Thin Controller` ([`src/controllers/apis/`](./src/controllers/apis/index.ts)) -> `Domain Service` ([`src/services/`](./src/services/index.ts)).
2. **Zero private keys in app runtime:** JWTs and CloudFront policies sign via [`KmsCryptoProvider`](./src/crypto/kmsSigner.ts) (asymmetric `ECC_NIST_P256` KMS in AWS, in-process P-256 locally); partner OAuth secrets encrypt under a separate symmetric KMS key.
3. **Blast-radius IAM proven in CI:** [`infra/securityPlaneStack.ts`](./infra/securityPlaneStack.ts) assigns 4 isolated Lambda IAM roles with `dynamodb:LeadingKeys` partition locks + a GitHub OIDC Permission Boundary, mechanically verified by [`tests/cdkIamAssertions.test.mjs`](./tests/cdkIamAssertions.test.mjs).

---

## 2. Read These 5 Files in Order

| Step | File | What to Look For |
| :-: | :--- | :--- |
| **1** | [`open-api.yaml`](./open-api.yaml) | Complete HTTP contract across JWKS, device auth, token rotation, playback leases, and OAuth vault |
| **2** | [`src/services/index.ts`](./src/services/index.ts) | Single `createServices(config)` DI composition root with fail-fast `TypeError` config validation & audit redaction |
| **3** | [`src/services/deviceAuthService.ts`](./src/services/deviceAuthService.ts) | RFC 8628 QR activation + OAuth 2.1 SHA-256 refresh rotation & family-wide replay revocation |
| **4** | [`src/services/playbackLeaseService.ts`](./src/services/playbackLeaseService.ts) | Server-authoritative `BEX-*` policy gates, DynamoDB TTL stream leases, and CloudFront signed cookies |
| **5** | [`infra/roleFactory.ts`](./infra/roleFactory.ts) | Per-Lambda least-privilege IAM roles (`dynamodb:LeadingKeys` + split KMS key isolation, zero wildcards) |

---

## 3. Subsystem Deep-Dive Map

| Layer | Start Here | Key Modules | Tests |
| :--- | :--- | :--- | :--- |
| **Router & Middleware DI** | [`src/router/index.ts`](./src/router/index.ts) | [`src/middleware/pipeline.ts`](./src/middleware/pipeline.ts), [`src/constants/envelopes.ts`](./src/constants/envelopes.ts) | [`controllersAndRouter.test.mjs`](./src/__tests__/unit/controllersAndRouter.test.mjs) |
| **Controllers (HTTP & Stream)** | [`src/controllers/index.ts`](./src/controllers/index.ts) | [`deviceAuthController.ts`](./src/controllers/apis/deviceAuthController.ts), [`playbackLeaseController.ts`](./src/controllers/apis/playbackLeaseController.ts), [`ttlRefreshController.ts`](./src/controllers/streamEvents/ttlRefreshController.ts) | [`controllersAndRouter.test.mjs`](./src/__tests__/unit/controllersAndRouter.test.mjs) |
| **Domain Services** | [`src/services/index.ts`](./src/services/index.ts) | [`deviceAuthService.ts`](./src/services/deviceAuthService.ts), [`playbackLeaseService.ts`](./src/services/playbackLeaseService.ts), [`oauthVaultService.ts`](./src/services/oauthVaultService.ts) | [`deviceAuthService.test.mjs`](./src/__tests__/unit/deviceAuthService.test.mjs), [`playbackLeaseService.test.mjs`](./src/__tests__/unit/playbackLeaseService.test.mjs), [`oauthVaultAndPipeline.test.mjs`](./src/__tests__/unit/oauthVaultAndPipeline.test.mjs) |
| **Crypto & DynamoDB Store** | [`src/crypto/index.ts`](./src/crypto/index.ts) · [`src/storage/index.ts`](./src/storage/index.ts) | [`kmsSigner.ts`](./src/crypto/kmsSigner.ts), [`tokenUtils.ts`](./src/crypto/tokenUtils.ts), [`dynamoClient.ts`](./src/storage/dynamoClient.ts) | [`storageAndCrypto.test.mjs`](./src/__tests__/unit/storageAndCrypto.test.mjs) |
| **AWS CDK & IAM Guardrails** | [`infra/index.ts`](./infra/index.ts) | [`securityPlaneStack.ts`](./infra/securityPlaneStack.ts), [`iamPolicies.ts`](./infra/iamPolicies.ts), [`oidcDeployRole.ts`](./infra/oidcDeployRole.ts) | [`tests/cdkIamAssertions.test.mjs`](./tests/cdkIamAssertions.test.mjs) |
| **Local Wire Server** | [`src/server/index.ts`](./src/server/index.ts) | [`createLocalWireServer.ts`](./src/server/createLocalWireServer.ts) | [`tests/wireProtocolIntegration.test.mjs`](./tests/wireProtocolIntegration.test.mjs) |

---

## 4. Common Engineering Recipes ("Where Do I Edit?")

- **Add a new API endpoint:** Document it in [`open-api.yaml`](./open-api.yaml), add a thin controller in [`src/controllers/apis/`](./src/controllers/apis/), wire the route in [`src/router/index.ts`](./src/router/index.ts), grant minimal `LeadingKeys`/KMS access in [`infra/roleFactory.ts`](./infra/roleFactory.ts), and verify with `npm run test:coverage:gate`.
- **Add a new IAM policy assertion:** Add a CloudFormation assertion in [`tests/cdkIamAssertions.test.mjs`](./tests/cdkIamAssertions.test.mjs) so CI rejects policy regressions automatically.
