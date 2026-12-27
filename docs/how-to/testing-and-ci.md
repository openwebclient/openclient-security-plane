<div align="center">

# Testing & CI Guide

**`openclient-security-plane` — Build-once merge gate, AWS OIDC deploy, CDK IAM assertions, wire protocol & coverage floors**

[<kbd>&nbsp;README&nbsp;</kbd>](../../README.md) [<kbd>&nbsp;Contributing&nbsp;</kbd>](../../CONTRIBUTING.md)

</div>

## Verification Commands

| Command | Purpose |
| :--- | :--- |
| `npm run typecheck` | Strict no-emit check of `src/`, `infra/`, and `tests/` (`tsconfig.test.json`) |
| `npm run lint` | RFC-001 AST lint (`0 any`, `0 @ts-*`) |
| `npm run build` | Single emit of compiled `src/` + `infra/` to `dist/` and `dist/package.json` for Lambda assets, CDK assertions, and tests |
| `npm run test:coverage:gate` | Runs unit + CDK IAM synthesis + wire-protocol tests against existing `dist/` and enforces 80/75/80 coverage floors |
| `npm run verify:ci` | One-command local reproduction: `lint → build (emits dist) → typecheck (needs dist) → test:coverage:gate` |

## Build-once CI contract

- **Merge gate:** `.github/workflows/pr-merge-gate.yml` keeps `build-command: npm run build && npm run typecheck` (with `typecheck-command: ''`) because test-project `tsconfig.test.json` imports emitted `dist/` modules — typecheck must run after `npm run build` in the same job. The two `tsc` passes are intentionally distinct: `npm run build` emits runtime/Lambda `dist/`, while `npm run typecheck` checks `src/ + infra/ + tests/` with `--noEmit`. Tests (`test:coverage:gate`) consume `dist/` and do not rebuild. Required check context `merge-gate / typecheck-lint-test-and-pr-gate` is unchanged. An attempted typecheck-before-build split failed PR CI with missing `dist/` module errors, so the fail-closed build→typecheck order is preserved (local `verify:ci` mirrors `lint → build → typecheck → coverage gate`).
- **AWS deploy (`deploy-aws.yml`):** `npm ci && npm run build` emits the Lambda asset set consumed by `aws-cdk deploy` (`cdk.json` runs `node infra/bin/app.ts`); CDK synth/type-stripping is not a duplicate TypeScript build. Post-deploy `/healthz` and JWKS CORS checks are unchanged.
- **Deferred candidates:** collapsing the two `tsc` invocations would require emitting test-project inputs or weakening test typechecking; measured cost is small and not worth losing the strict test-project check. Recorded with rationale instead of changing gates.
- **Rollback path:** revert the merge-gate comment/docs and remove the additive `verify:ci` script plus this doc. No caches or artifacts are persisted.

## Evidence

- Baseline `main` (`b32db60`): merge gate `51864309257`, deploy `51864308910`; merge-gate build step bundled `npm run build && npm run typecheck` and ran tests against the emitted `dist/`.
- After change: same checks in fail-closed order (`typecheck → lint → build → coverage gate`), one emit (`npm run build`), no duplicate test build; local `npm run verify:ci` evidence is recorded on the PR.
- `v2.49` compliance (`98` total rules: `43` static / `55` semantic): 1:1 behavioral `__tests__/<module>.test.ts` mirroring (`#358`), Node `"imports"` `#...` + max relative depth 1 (`#359`), composition-root defaults (`#152`), and living docs sync (`#150`).

---

## Where to Go Next

- **Status:** You have the build-once merge gate, AWS OIDC deploy, and `v2.49` verification workflow for `openclient-security-plane`.
- **Next Logical Steps:** [**← How-To Guides**](./README.md) &nbsp;·&nbsp; [**🤝 Contributing Guide →**](../../CONTRIBUTING.md) &nbsp;·&nbsp; [**📚 Docs Hub →**](../README.md)
