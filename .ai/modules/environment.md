---
description: Verified environment facts for openclient-security-plane (re-verify when older than 30 days)
---
# Environment Facts

- Node.js `22.18.0` pinned in `.nvmrc` and `package.json` `"engines"`, running TypeScript `.ts` tests natively via `node --test` (verifiedAt: 2026-12-27)
- TypeScript `5.9.3` strict mode (`exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `verbatimModuleSyntax`) compiles `src/` and `infra/` to `dist/` with `#src/*` and `#infra/*` subpath maps (verifiedAt: 2026-12-27)
- Local wire server (`scripts/run-local-server.ts`) and AWS CDK synthesis (`infra/bin/app.ts`) execute offline at `$0` without AWS credentials (verifiedAt: 2026-12-27)
