<div align="center">

# Contributing to OpenClient Security Plane

**RFC-001 v2.3 modularity, zero-wildcard AWS IAM, strict TypeScript & dual-mode verification guidelines**

[<kbd>&nbsp;README&nbsp;</kbd>](./README.md) [<kbd>&nbsp;Codebase Tour&nbsp;</kbd>](./CODEBASE_TOUR.md) [<kbd>&nbsp;Demo&nbsp;</kbd>](./DEMO.md) [<kbd>&nbsp;Security Policy&nbsp;</kbd>](./SECURITY.md) [<kbd>&nbsp;Code of Conduct&nbsp;</kbd>](./CODE_OF_CONDUCT.md)

</div>

---

1. Follow `RFC-001 v2.3` (`<= 150 LOC` soft target / `<= 250 LOC` hard ceiling for non-test source files, one exported class per file, barrels in every source subdirectory, §6.6 Middleware-DI boundaries, §7.5 semantic readability and contract JSDoc, zero `: any` / `@ts-*`).
2. Never add wildcard IAM actions (`*` / `service:*`) or wildcard IAM resources (`*`) in `infra/`.
3. Verify locally before opening a PR:
   ```bash
   npm run typecheck && npm run lint && npm test && npm run quality:check
   ```
