# OpenClient Security Control Plane (Always-Loaded Core)

Cloud-agnostic zero-trust auth, OAuth 2.1 replay revocation, DynamoDB ABAC leases, encrypted partner vault, OTT edge API, and OpenAPI 3.1 control plane.

## Repository Layout
- `src/`: Domain services, Middleware-DI router, thin controllers, cryptographic KMS/JWT ports, OTT edge handlers, and storage adapters.
- `infra/`: AWS CDK stack (`SecurityPlaneStack`), least-privilege IAM role/policy factories, GitHub OIDC boundary, and `deploymentDefaults.ts` composition-root defaults.
- `scripts/`: Local wire-protocol entrypoint (`run-local-server.ts`).
- `tests/`: Tier 2 CDK IAM assertion, OpenAPI 3.1 contract parity, and dual-mode wire-protocol integration suites.
- Contracts: [`open-api.yaml`](./open-api.yaml), [`ott-open-api.yaml`](./ott-open-api.yaml).

## Non-Negotiable Invariants
- **Middleware-DI (`MUST`):** `Router -> Middleware DI -> Thin Controller -> Domain Service`. Zero `new *Service(...)` or `process.env` reads inside `src/controllers/`.
- **Zero-Trust IAM & Split KMS (`MUST`):** Zero wildcard `*` IAM actions or resources; enforce `dynamodb:LeadingKeys` partition isolation (`DEVICE#*`, `USERCODE#*`, `TOKEN#*`, `LEASE#*`, `VAULT#*`, `CHANNEL#*`, `OTT_CATALOG#*`, `OTT_USER#*`); separate asymmetric signing (`kms:Sign`) from symmetric rotated vault encryption; keep `infra/deploymentDefaults.ts` as the sole owner of repo-specific deployment defaults.
- **Strict TypeScript & Modularity (`MUST`):** Zero `any`, `@ts-*`, or unsafe `as` casts; enable `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `verbatimModuleSyntax`; keep non-test modules `<= 150` LOC soft with barrel `index.ts` exports and `#src/` / `#infra/` / `#scripts/` subpath imports for `>= 2` parent hops.
- **1:1 Tests & OpenAPI Parity (`MUST`):** Mirror every behavioral module in `<dir>/__tests__/<module>.test.ts`; never log raw secrets/tokens; keep `open-api.yaml` and `ott-open-api.yaml` 1:1 with router & API Gateway routes.
- **Verification (`MUST`):** Run `npm run typecheck && npm run lint && npm run build && npm test && npm run test:coverage:gate && npm run quality:check` after the final edit.
