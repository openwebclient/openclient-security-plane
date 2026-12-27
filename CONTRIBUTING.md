<div align="center">

# Contributing to OpenClient Security Plane

**End-to-end onboarding for RFC-001..007 v2.49 (`98` rules: `43` static / `55` semantic) zero-trust serverless development, OpenAPI 3.1 parity, `npmjs.org` tooling, and live AWS CDK deployment.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![RFC v2.49: 98 Rules](https://img.shields.io/badge/Standard-RFCs%20v2.49%20(98%20Rules)-0ea5e9.svg)](https://github.com/bbcawodu/engineering-rfcs)
[![Zero-Wildcard IAM](https://img.shields.io/badge/AWS%20IAM-Zero%20Wildcards-FF9900.svg)](#4-aws-onboarding--live-serverless-deployment)
[![OpenAPI 3.1](https://img.shields.io/badge/OpenAPI%203.1-41%20Verified%20Routes-10b981.svg)](./open-api.yaml)

**Jump to:** &nbsp; [**🧰 Full Stack Onboarding ↗**](https://github.com/bbcawodu/engineering-rfcs/blob/main/docs/TECH_STACK_ONBOARDING.md) &nbsp;·&nbsp; [**📖 README →**](./README.md) &nbsp;·&nbsp; [**📚 Docs Hub →**](./docs/README.md) &nbsp;·&nbsp; [**🧭 Codebase Tour →**](./CODEBASE_TOUR.md) &nbsp;·&nbsp; [**🎬 Visual Demo →**](./DEMO.md) &nbsp;·&nbsp; [**🔐 Security OpenAPI YAML →**](./open-api.yaml) &nbsp;·&nbsp; [**📺 OTT Edge OpenAPI YAML →**](./ott-open-api.yaml) &nbsp;·&nbsp; [**🔒 Security Policy →**](./SECURITY.md) &nbsp;·&nbsp; [**🤝 Code of Conduct →**](./CODE_OF_CONDUCT.md)

</div>

> [!IMPORTANT]
> Every IAM policy, KMS key grant, DynamoDB `LeadingKeys` prefix, and API Gateway route change must have matching automated assertions in [`tests/cdkIamAssertions.test.ts`](./tests/cdkIamAssertions.test.ts) and OpenAPI 3.1 contract parity tests before merging.

---

## Key Terms (Formal & Plain Language)

- **Zero-Trust Control Plane:** Treating every client device (browser, Smart TV, console) as untrusted and enforcing tokens, entitlements, and concurrency limits cryptographically on the server.
- **`dynamodb:LeadingKeys` ABAC:** Attribute-Based Access Control restricting each Lambda IAM role to exact DynamoDB partition-key prefixes (e.g., `DEVICE#*`, `LEASE#*`, `VAULT#*`, `OTT_USER#*`) so a compromised function cannot read or mutate another domain's rows.
- **Split KMS Blast Radius:** Using an asymmetric hardware signing key (`kms:Sign`) for short-lived JWTs/edge cookies and a separate rotated symmetric key for encrypting stored third-party OAuth tokens—private keys never exist in Lambda memory.
- **Denial-of-Wallet Bounds:** Hard infrastructure limits (DynamoDB TTL auto-expiry, bounded Lambda concurrency, API Gateway throttling, SQS DLQs, zero NAT Gateways) preventing runaway AWS bills during abuse or retry storms.
- **GitHub OIDC Permission Boundary:** IAM role federated directly to GitHub's immutable subject claim (`repo:<owner>@<owner-id>/<repo>@<repo-id>:ref:refs/heads/<branch>`) with an attached Permission Boundary capping maximum privileges—zero static AWS access keys in CI.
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

## 2. Engineering & IAM Standards (`RFC-001..007 v2.49` & `RFC-003 v1.9`)

- **Strict TypeScript (`0 any`):** Never use `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, or `@ts-nocheck`.
- **Modularity, 1:1 Behavioral Tests & Subpath `#...` Imports (`#358`, `#359`, `#152`, `#150`):** Keep non-test source files `<= 150 LOC` soft (`<= 250 LOC` hard ceiling), export at most one class per file, include barrel `index.ts` files in every source subdirectory, mirror behavioral modules 1:1 in `__tests__/<module>.test.ts` (deterministic exemptions for barrels, types, and pure static catalogs), use Node `package.json` `"imports"` (`#...`) with max relative depth `1`, declare composition-root defaults in `infra/deploymentDefaults.ts` without reading `process.env.*` inside `controllers/`, and keep package docs synced (`#150`).
- **Zero Wildcard IAM:** Never introduce `*` actions, `service:*` wildcards, or `Resource: "*"` in `infra/`. Every Lambda role must scope DynamoDB access with `dynamodb:LeadingKeys` and split KMS key permissions strictly (`kms:Sign` vs `kms:Encrypt`/`kms:Decrypt`).
- **OpenAPI 3.1 Contract Parity:** Whenever you add, rename, or remove an HTTP route or status code, update [`open-api.yaml`](./open-api.yaml) or [`ott-open-api.yaml`](./ott-open-api.yaml) in the same PR so automated route-parity tests stay green.
- **CORS Origin Allowlist:** Update both [`infra/httpApiFactory.ts`](./infra/httpApiFactory.ts) and [`tests/cdkIamAssertions.test.ts`](./tests/cdkIamAssertions.test.ts) when adding new authorized client origins (such as [openwebclient.github.io ↗](https://openwebclient.github.io)).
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

## 4. Org-Scale AWS Credential Onboarding & Live Serverless Deployment

> **Zero Root · Zero Static Keys (`RFC-003 §2.3`):** Never use the AWS Root user (`arn:aws:iam::<acct>:root`) for CLI/CDK work, and never create long-term `AKIA*` IAM User access keys. Humans authenticate via **AWS IAM Identity Center (SSO)**; CI/CD authenticates via **GitHub Actions OIDC + IAM Permission Boundary**.

### A. Human Engineers — AWS IAM Identity Center (SSO)

1. **One-Time Org Admin Setup (AWS Console, `$0/mo`):**
   - Enable **AWS IAM Identity Center** in your home region (e.g., `us-east-1`), then lock the AWS Root user behind MFA.
   - Create Groups (`PlatformAdmins`, `Developers`, `ReadOnlyAuditors`) and Permission Sets (`AdministratorAccess` for bootstrap/break-glass, `PowerUserAccess` or scoped deploy policy for daily work, `ViewOnlyAccess` for audits).
   - Assign engineers to the appropriate Group + AWS Account.
2. **Every Engineer's 30-Second Local Setup (`~/.aws/config`):**

Replace `my-sso-session` with the SSO session name you configured (or plan to use); existing profiles can be listed with `aws configure list-profiles`. The `sso_session` values below must match the `[sso-session ...]` header exactly.

```ini
[sso-session my-sso-session]
sso_start_url = https://<YOUR-SSO-SUBDOMAIN>.awsapps.com/start
sso_region = us-east-1
sso_registration_scopes = sso:account:access

[profile org-dev]
sso_session = my-sso-session
sso_account_id = <DEV_ACCOUNT_ID>
sso_role_name = PowerUserAccess
region = us-east-1
output = json

[profile org-admin]
sso_session = my-sso-session
sso_account_id = <DEV_ACCOUNT_ID>
sso_role_name = AdministratorAccess
region = us-east-1
output = json
```

3. **Sign In & Verify Short-Lived STS Session:**

Signing in via `--profile` resolves the profile's configured `sso_session` automatically:

```bash
aws sso login --profile org-admin
# Alternative when targeting the session directly (use the name from ~/.aws/config):
# aws sso login --sso-session <sso-session-name>
aws sts get-caller-identity --profile org-admin
```

### B. One-Time CDK Account Bootstrap & GitHub OIDC Provider

Bootstrap each AWS account and region once using your SSO admin profile (never root):

```bash
npx aws-cdk bootstrap aws://<ACCOUNT_ID>/<REGION> --profile org-admin
```

### C. Synthesize, Diff & Deploy (`OpenClientSecurityPlane-dev` — Node.js 24 ARM64)

Compile TypeScript first (`npm run build`), then synthesize and deploy the `dev` stack (DynamoDB PITR defaults off in `dev` for free-tier `$0` operation; `prod` enables PITR). All Lambdas run on **Node.js 24 (`NODEJS_24_X`) ARM64**:

```bash
npm run build
npx aws-cdk synth -c stage=dev -c githubOrg=openwebclient -c githubRepo=openclient-security-plane --profile org-admin
npx aws-cdk diff OpenClientSecurityPlane-dev -c stage=dev -c githubOrg=openwebclient -c githubRepo=openclient-security-plane --profile org-admin
npx aws-cdk deploy OpenClientSecurityPlane-dev -c stage=dev -c githubOrg=openwebclient -c githubRepo=openclient-security-plane --profile org-admin
```

> The CDK app defines named composition-root defaults in `infra/deploymentDefaults.ts` for `stage`, `githubOrg`, `githubRepo`, `githubOwnerId`, `githubRepoId`, and `awsRegion`; override any with `-c <key>=<value>` for forks or other repositories. The GitHub Actions deploy workflow injects `${{ github.repository_owner_id }}` / `${{ github.repository_id }}` explicitly. The trust policy uses GitHub's immutable OIDC subject format (`repo:<owner>@<owner-id>/<repo>@<repo-id>:ref:refs/heads/<branch>`).

### D. Automated CI/CD Deploys (Passwordless GitHub OIDC)

After deploying the OIDC role once via SSO, GitHub Actions assumes short-lived STS tokens automatically on every merge to `main` via `aws-actions/configure-aws-credentials@v4` with `role-to-assume` — **zero static AWS secrets in GitHub Settings**.

### E. Post-Deploy Live Smoke Test

Replace `<API_URL>` with the `HttpApiUrl` stack output printed by `cdk deploy`:

```bash
curl -fsS "<API_URL>/healthz"
curl -fsS "<API_URL>/.well-known/jwks.json"
```

### F. GitHub Actions OIDC & Teardown

- The stack provisions an IAM OIDC deploy role locked to GitHub's immutable subject claim (`repo:<owner>@<owner-id>/<repo>@<repo-id>:ref:refs/heads/main`) with an attached Permission Boundary — never create static IAM user access keys for CI.
- Never commit `cdk.out/` or `.env` files.
- Tear down non-production stacks when no longer needed:

```bash
npx aws-cdk destroy OpenClientSecurityPlane-dev -c stage=dev -c githubOrg=openwebclient -c githubRepo=openclient-security-plane
```

---

- **Executable RFC Compliance Gate (`RFC-001 §10.5`):** `.github/workflows/rfc-compliance.yml` scores PR diffs against pinned `v2.49` (`98` total rules: `43` static mechanical / `55` semantic; overrideable via `vars.RFC_REPO` / `--rfc-source`), enforcing `FM-1`..`FM-5` guardrails (pinned immutable tags, deterministic Tier 1 `MUST` blocking, diff scoping, offline fallback).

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


---

## AI-Assisted Contributions (`RFC-004`)

AI assistants are welcome under [**RFC-004 — AI Usage, Agentic Governance & Verification Invariants ↗**](https://github.com/bbcawodu/engineering-rfcs/blob/main/rfcs/rfc-004/README.md):
- **Human Ownership & Post-Edit Proof (`MUST`):** Review every AI-generated line, execute all local checks *after* your final edit, and confirm the AI verification checkbox in `.github/PULL_REQUEST_TEMPLATE.md`.
- **Zero Placeholder Stubs & Zero Fabrication (`MUST`):** Zero `TODO: implement` / `Not implemented` stubs in production code and zero fabricated URLs, benchmarks, or UI labels.
- **Data Privacy (`MUST`):** Never paste credentials, `.env` files, PII, or proprietary former-employer code into external prompts or commits.
- **Single-Source Agent Contract (`SHOULD`):** Follow [`AGENTS.md`](./AGENTS.md) and keep blocking CI checks strictly deterministic (`FM-2`).
