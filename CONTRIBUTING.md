# Contributing to OpenClient Security Plane

1. Follow `RFC-001 v2.1` (`<= 150 LOC` non-test source files, one exported class per file, barrels in every source subdirectory, §6.6 Middleware-DI boundaries, §7.5 semantic readability and contract JSDoc, zero `: any` / `@ts-*`).
2. Never add wildcard IAM actions (`*` / `service:*`) or wildcard IAM resources (`*`) in `infra/`.
3. Verify locally before opening a PR:
   ```bash
   npm run typecheck && npm run lint && npm test && npm run quality:check
   ```
