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
| `npm run verify:ci` | One-command local reproduction of the merge-gate sequence |

## Build-once CI contract

- **Merge gate:** `.github/workflows/pr-merge-gate.yml` now runs `typecheck-command: npm run typecheck` before lint/build instead of bundling `npm run build && npm run typecheck` into `build-command`. The two `tsc` invocations are intentionally distinct: `typecheck` checks `src/ + infra/ + tests/` with `--noEmit`, while `build` emits runtime/Lambda assets to `dist/`. Tests (`test:coverage:gate`) consume compiled `dist/` and do not rebuild. Required check context `merge-gate / typecheck-lint-test-and-pr-gate` is unchanged.
- **AWS deploy (`deploy-aws.yml`):** `npm ci && npm run build` emits the Lambda asset set consumed by `aws-cdk deploy` (`cdk.json` runs `node infra/bin/app.ts`); CDK synth/type-stripping is not a duplicate TypeScript build. Post-deploy `/healthz` and JWKS CORS checks are unchanged.
- **Deferred candidates:** collapsing the two `tsc` invocations would require emitting test-project inputs or weakening test typechecking; measured cost is small and not worth losing the strict test-project check. Recorded with rationale instead of changing gates.
- **Rollback path:** revert the one-line merge-gate `with:` block and remove the additive `verify:ci` script plus this doc. No caches or artifacts are persisted.

## Evidence

- Baseline `main` (`b32db60`): merge gate `51864309257`, deploy `51864308910`; merge-gate build step bundled `npm run build && npm run typecheck` and ran tests against the emitted `dist/`.
- After change: same checks in fail-closed order (`typecheck → lint → build → coverage gate`), one emit (`npm run build`), no duplicate test build; local `npm run verify:ci` evidence is recorded on the PR.
