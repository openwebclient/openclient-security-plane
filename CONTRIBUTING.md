<div align="center">

# Contributing to OpenClient Security Plane

**End-to-end onboarding for RFC-001 v2.5 / RFC-003 v1.5 zero-trust serverless development, OpenAPI 3.1 parity, `npmjs.org` tooling, and live AWS CDK deployment.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![RFC-003 v1.5](https://img.shields.io/badge/Standard-RFC--003%20v1.5-0ea5e9.svg)](https://github.com/bbcawodu/engineering-rfcs)
[![Zero-Wildcard IAM](https://img.shields.io/badge/AWS%20IAM-Zero%20Wildcards-FF9900.svg)](#4-aws-onboarding--live-serverless-deployment)
[![OpenAPI 3.1](https://img.shields.io/badge/OpenAPI%203.1-41%20Verified%20Routes-10b981.svg)](./open-api.yaml)

**Jump to:** &nbsp; [**📖 README →**](./README.md) &nbsp;·&nbsp; [**🧭 Codebase Tour →**](./CODEBASE_TOUR.md) &nbsp;·&nbsp; [**🎬 Visual Demo →**](./DEMO.md) &nbsp;·&nbsp; [**🔐 Security OpenAPI YAML →**](./open-api.yaml) &nbsp;·&nbsp; [**📺 OTT Edge OpenAPI YAML →**](./ott-open-api.yaml) &nbsp;·&nbsp; [**🔒 Security Policy →**](./SECURITY.md) &nbsp;·&nbsp; [**🤝 Code of Conduct →**](./CODE_OF_CONDUCT.md)

</div>

> [!IMPORTANT]
> Every IAM policy, KMS key grant, DynamoDB `LeadingKeys` prefix, and API Gateway route change must have matching automated assertions in [`tests/cdkIamAssertions.test.mjs`](./tests/cdkIamAssertions.test.mjs) and OpenAPI 3.1 contract parity tests before merging.

---

## Key Terms (Formal & Plain Language)

- **Zero-Trust Control Plane:** Treating every client device (browser, Smart TV, console) as untrusted and enforcing tokens, entitlements, and concurrency limits cryptographically on the server.
- **`dynamodb:LeadingKeys` ABAC:** Attribute-Based Access Control restricting each Lambda IAM role to exact DynamoDB partition-key prefixes (e.g., `DEVICE#*`, `LEASE#*`, `VAULT#*`, `OTT_USER#*`) so a compromised function cannot read or mutate another domain's rows.
- **Split KMS Blast Radius:** Using an asymmetric hardware signing key (`kms:Sign`) for short-lived JWTs/edge cookies and a separate rotated symmetric key for encrypting stored third-party OAuth tokens—private keys never exist in Lambda memory.
- **Denial-of-Wallet Bounds:** Hard infrastructure limits (DynamoDB TTL auto-expiry, bounded Lambda concurrency, API Gateway throttling, SQS DLQs, zero NAT Gateways) preventing runaway AWS bills during abuse or retry storms.
- **GitHub OIDC Permission Boundary:** IAM role federated directly to `repo:openwebclient/openclient-security-plane:ref:refs/heads/main` with an attached Permission Boundary capping maximum privileges—zero static AWS access keys in CI.
- **Dual-Mode Verification:** Running the exact same wire-protocol test suite against a zero-dependency local HTTP server by default (`$0` cost) or against a live AWS API Gateway endpoint via environment variable override.

---

## 1. Local Prerequisites & Zero-Cost Verification

Install the pinned toolchain before running any commands:

- **Node.js:** `>= 22.18.0` (pinned in [`.nvmrc`](./.nvmrc) — run `nvm use`)
- **npm:** `>= 10`
- **AWS CLI v2 (`aws`):** required only for live AWS deployments (all unit, synthesized CDK IAM, wire-protocol, and OpenAPI parity tests run locally at `$0`)

Clone, install, and verify locally:

```bash
git clone https://github.com/openwebclient/openclient-security-plane.git
cd openclient-security-plane
nvm use
npm ci
npm run typecheck
npm run lint
npm run build
npm run test:coverage:gate
npm run test:cdk
npm run test:wire
npm run quality:check
```

Start the local zero-dependency Security Plane + OTT Edge wire server for interactive testing:

```bash
npm run dev:server
```

---

## 2. Engineering & IAM Standards (`RFC-001 v2.5` & `RFC-003 v1.5`)

- **Strict TypeScript (`0 any`):** Never use `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, or `@ts-nocheck`.
- **Modularity & §6.6 Middleware-DI:** Keep non-test source files `<= 150 LOC` soft (`<= 250 LOC` hard ceiling), export at most one class per file, include barrel `index.ts` files in every source subdirectory, and never read `process.env.*` directly inside `controllers/` (inject config via middleware/bootstrap).
- **Zero Wildcard IAM:** Never introduce `*` actions, `service:*` wildcards, or `Resource: "*"` in `infra/`. Every Lambda role must scope DynamoDB access with `dynamodb:LeadingKeys` and split KMS key permissions strictly (`kms:Sign` vs `kms:Encrypt`/`kms:Decrypt`).
- **OpenAPI 3.1 Contract Parity:** Whenever you add, rename, or remove an HTTP route or status code, update [`open-api.yaml`](./open-api.yaml) or [`ott-open-api.yaml`](./ott-open-api.yaml) in the same PR so automated route-parity tests stay green.
- **CORS Origin Allowlist:** Update both [`infra/httpApiFactory.ts`](./infra/httpApiFactory.ts) and [`tests/cdkIamAssertions.test.mjs`](./tests/cdkIamAssertions.test.mjs) when adding new authorized client origins (such as `https://openwebclient.github.io`).
- **Safe Error & Log Hygiene:** Never log raw access tokens, refresh tokens, KMS ciphertexts, or PII; separate `warn` (optional enrichments), `info` (expected `BEX-*` business gates), and `error` (unexpected crashes).

---

## 3. Consuming Platform npm Tooling (`@build-once-spa/deploy-cli`)

This repo installs `@build-once-spa/deploy-cli` directly from public `npmjs.org` as a `devDependency` for RFC linting, quality checks, and coverage gates.

- Update to a newer platform CLI release:

```bash
npm install --save-dev @build-once-spa/deploy-cli@latest
npm run lint && npm run quality:check
```

- Test against an unpublished local build via Verdaccio without committing `.npmrc` tokens:

```bash
NPM_REGISTRY_URL=http://127.0.0.1:4873 npm install --save-dev @build-once-spa/deploy-cli@latest
```

---

## 4. AWS Onboarding & Live Serverless Deployment

### A. Authenticate & Verify Your AWS Account

```bash
aws login
# or: aws configure
aws sts get-caller-identity
```

### B. One-Time CDK Account Bootstrap

Bootstrap each AWS account and region once before your first deployment:

```bash
npx aws-cdk bootstrap aws://<ACCOUNT_ID>/<REGION>
```

### C. Synthesize, Diff & Deploy (`OpenClientSecurityPlane-dev`)

Compile TypeScript first (`npm run build`), then synthesize and deploy the `dev` stack (DynamoDB PITR defaults off in `dev` for free-tier `$0` operation; `prod` enables PITR):

```bash
npm run build
npx aws-cdk synth -c stage=dev -c githubOrg=openwebclient -c githubRepo=openclient-security-plane
npx aws-cdk diff OpenClientSecurityPlane-dev -c stage=dev -c githubOrg=openwebclient -c githubRepo=openclient-security-plane
npx aws-cdk deploy OpenClientSecurityPlane-dev -c stage=dev -c githubOrg=openwebclient -c githubRepo=openclient-security-plane
```

### D. Post-Deploy Live Smoke Test

Replace `<API_URL>` with the `HttpApiUrl` stack output printed by `cdk deploy`:

```bash
curl -fsS "<API_URL>/health"
curl -fsS "<API_URL>/.well-known/jwks.json"
```

### E. GitHub Actions OIDC & Teardown

- The stack provisions an IAM OIDC deploy role locked to `repo:openwebclient/openclient-security-plane:ref:refs/heads/main` with an attached Permission Boundary — never create static IAM user access keys for CI.
- Never commit `cdk.out/` or `.env` files.
- Tear down non-production stacks when no longer needed:

```bash
npx aws-cdk destroy OpenClientSecurityPlane-dev -c stage=dev -c githubOrg=openwebclient -c githubRepo=openclient-security-plane
```

---

- **Executable RFC Compliance Gate (`RFC-001 §10.5`):** `.github/workflows/rfc-compliance.yml` scores PR diffs against pinned `v2.6` (overrideable via `vars.RFC_REPO` / `--rfc-source`), enforcing `FM-1`..`FM-4` guardrails (pinned immutable tags, deterministic Tier 1 `MUST` blocking, diff scoping, offline fallback).

## 5. Pull Request & Merge Gate Checklist

Run the full verification suite locally before opening a PR:

```bash
npm run typecheck
npm run lint
npm run build
npm run test:coverage:gate
npm run test:cdk
npm run test:wire
npm run quality:check
npm run rfc:score
```

- Complete every required section in `.github/PULL_REQUEST_TEMPLATE.md`.
- Coverage floors (`80%` lines / `75%` branches / `80%` functions) and all 7 CDK IAM assertions must pass with zero warnings.
