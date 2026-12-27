---
description: 3-tier test pyramid, 1:1 colocated unit tests, OpenAPI 3.1 parity, and dual-mode wire testing
---
# Testing, Coverage & OpenAPI Parity

- **Tier 1 (`npm run test:unit`):** 1:1 colocated `<dir>/__tests__/<module>.test.ts` suites across `src/`, `infra/`, and `scripts/`, using `#src/*`, `#infra/*`, and `#scripts/*` subpath imports.
- **Tier 2 (`npm run test:cdk` & `npm run test:wire`):**
  - [`tests/cdkIamAssertions.test.ts`](../../tests/cdkIamAssertions.test.ts) asserts synthesized CloudFormation IAM policies, KMS isolation, OIDC boundaries, and denial-of-wallet bounds offline.
  - [`tests/openApiContractIntegration.test.ts`](../../tests/openApiContractIntegration.test.ts) verifies 1:1 route parity across CDK API Gateway v2 routes and OpenAPI 3.1 YAML specs (`43` routes).
  - [`tests/wireProtocolIntegration.test.ts`](../../tests/wireProtocolIntegration.test.ts) runs end-to-end HTTP flows against the local wire server (`$0`) or `SECURITY_PLANE_LIVE_URL`.
- **Coverage Gate (`npm run test:coverage:gate`):** Covers `src/**`, `infra/**`, and `scripts/**` (`>= 80%` lines, `>= 75%` branches, `>= 80%` functions).
