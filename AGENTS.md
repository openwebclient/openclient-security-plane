<div align="center">

# AGENTS.md — OpenClient Security Control Plane

**AI agent operating contract for the cloud-agnostic zero-trust auth, OAuth 2.1 replay revocation, DynamoDB ABAC lease, partner vault, and OpenAPI 3.1 control plane.**

**Jump to:** &nbsp; [**🏠 README →**](./README.md) &nbsp;·&nbsp; [**🗺️ Codebase Tour →**](./CODEBASE_TOUR.md) &nbsp;·&nbsp; [**🎬 Demo →**](./DEMO.md) &nbsp;·&nbsp; [**📜 OpenAPI Spec →**](./open-api.yaml)

</div>

---

## Governing Standards & Mechanical Invariants

Follow **RFC-001 v2.5**, **RFC-002 v1.5**, and **RFC-003 v1.5** across every edit:

- **Middleware-DI Pipeline (`MUST`):** Enforce `Router -> Middleware DI (createServices + immutable event.dependencies) -> Thin Controller -> Domain Service`. Zero `new *Service(...)` or direct `process.env.*` reads inside `controllers/`.
- **Zero-Trust IAM & Cloud-Agnostic Ports (`MUST` / `SHOULD`):** Zero wildcard `*` IAM actions or resources; enforce `dynamodb:LeadingKeys` partition locks (`DEVICE#*`/`TOKEN#*`, `LEASE#*`, `VAULT#*`, `CHANNEL#*`, `OTT_*`); separate asymmetric KMS signing (`kms:Sign`, `kid` JWKS rotation, JWT TTL `<= 900s`) from symmetric rotated vault encryption; keep domain services bound to vendor-neutral ports (`KeyValueStore`, `AsymmetricSigner`, `EnvelopeCipher`, `EventPublisher`); enforce DLQs, API throttling, and Lambda timeout/memory bounds.
- **Defensive Runtime & Error Hygiene (`MUST` / `SHOULD`):** Zero `: any` or `@ts-*` suppressions; zero silent empty `catch {}` blocks; guard untrusted iterables before looping; classify partner fan-out failures into 3 strict buckets (bounded retry, fail-fast insufficient scope, self-healing corrupt-token delete); never retry `429`; recursively redact audit logs; verify OpenAPI 3.1 route parity automatically; keep `.nvmrc` aligned with `package.json` `"engines"`.
- **Org-Scale AWS Onboarding & Verified UI Walkthroughs (`MUST`):** Humans use AWS IAM Identity Center (`aws sso login`) and CI/CD uses GitHub OIDC + IAM Permission Boundary (zero Root in CLI, zero static `AKIA*` keys); pin Lambdas to active LTS (`NODEJS_24_X`); never guess or over-compress manual AWS Console setup steps — verify live official docs and spell out every screen, field, email/MFA pause, and success cue explicitly.
- **AI Governance & Zero-Stub/Zero-Fabrication Discipline (`MUST` — [RFC-004](https://github.com/bbcawodu/engineering-rfcs/blob/main/rfcs/rfc-004/README.md)):** Never claim build/test/deploy checks pass without running them *after* the final edit; zero unimplemented `TODO: implement` / `Not implemented` stubs in production code; zero fabricated URLs, benchmarks, or UI labels; keep blocking CI gates strictly deterministic (`FM-2`) and irreversible actions human-gated.

## Required Verification Before Completing Changes

```bash
npm run typecheck && npm run lint && npm run build && npm run test:unit && npm run test:cdk && npm run test:wire && npm run coverage:gate && npm run quality:check
```
