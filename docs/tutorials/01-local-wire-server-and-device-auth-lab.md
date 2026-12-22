<div align="center">

# Tutorial 01 — Local Wire Server, Replay Revocation & CDK IAM Lab

**A 15-minute zero-AWS-credential lab: run the full zero-trust wire server locally, verify KMS/JWKS & OAuth 2.1 replay revocation, and assert least-privilege CloudFormation IAM.**

[![AWS Credentials: None](https://img.shields.io/badge/AWS%20Credentials-None%20Required-22c55e.svg)](#step-1--run-unit-wire-and-cdk-iam-suites)

**Jump to:** &nbsp; [**← Docs Hub**](../README.md) &nbsp;·&nbsp; [**Step 1: Full Suite →**](#step-1--run-unit-wire-and-cdk-iam-suites) &nbsp;·&nbsp; [**Step 2: Live Local Server →**](#step-2--probe-jwks-and-healthz-locally) &nbsp;·&nbsp; [**Step 3: Coverage Gate →**](#step-3--verify-lint-and-coverage-floor)

</div>

---

## Step 1 — Run Unit, Wire, and CDK IAM Suites

```bash
npm ci
npm run build
npm run test:unit
npm run test:cdk
npm run test:wire
```

Observe how `tests/cdkIamAssertions.test.ts` synthesizes `infra/securityPlaneStack.ts` offline and fails immediately if any Lambda role gains wildcard permissions or loses `dynamodb:LeadingKeys` partition locks.

## Step 2 — Probe JWKS and `/healthz` Locally

Start the local zero-dependency wire server in terminal 1, then probe `/healthz` and `/.well-known/jwks.json` in terminal 2:

```bash
npm run dev:server
# In a second terminal:
curl -s http://127.0.0.1:8787/healthz
curl -s http://127.0.0.1:8787/.well-known/jwks.json
```

## Step 3 — Verify Lint and Coverage Floor

```bash
npm run typecheck && npm run lint && npm run test:coverage:gate
```

---

## Where to Go Next

- **Status:** Tutorial 1 of 1 complete.
- **Next Logical Steps:** [**🤖 AI Operator Playbook →**](../how-to/ai-assisted-development.md) &nbsp;·&nbsp; [**📐 OpenAPI & IAM Contracts →**](../reference/openapi-and-iam-capability-contracts.md) &nbsp;·&nbsp; [**← Docs Hub**](../README.md)
