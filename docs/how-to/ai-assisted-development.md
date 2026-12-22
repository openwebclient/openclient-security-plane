<div align="center">

# How-To — AI-Assisted Development (`openclient-security-plane`)

**RFC-standard single-entrypoint multi-tool workflow, teardown procedure, zero-trust IAM/KMS guardrails, and anti-atrophy comprehension habits.**

[![Security: Zero-Trust](https://img.shields.io/badge/Security-Zero--Trust%20IAM%20%2B%20KMS-ef4444.svg)](#2-security-plane-ai-guardrails)

**Jump to:** &nbsp; [**← Docs Hub**](../README.md) &nbsp;·&nbsp; [**1. Single Entrypoint & Teardown →**](#1-single-entrypoint-operating-model-and-session-teardown) &nbsp;·&nbsp; [**2. Security Guardrails →**](#2-security-plane-ai-guardrails) &nbsp;·&nbsp; [**3. Comprehension Habits →**](#closing-the-codebase-comprehension-gap-5-anti-atrophy-habits)

</div>

---

## 1. Single-Entrypoint Operating Model and Session Teardown

**Rule #1 — One Active Interactive Window (Never 3 Open TUIs on One Repo):** Do **not** keep `agy`, `opencode`, and `gemini` interactive sessions open at the same time against the same repository working copy. Concurrent interactive writers cause context fragmentation and Git working-tree collisions.

- **Default entrypoint is `agy` (Antigravity):** Keep one `agy` session for planning, architecture, and cross-repo orchestration.
- **Pattern A — Headless Delegation (Default, Zero Window Switching):** Stay inside `agy` and invoke `$0` one-shot commands (`opencode run -m opencode/deepseek-v4.1-flash-free "..."` or `gemini -p "..."`) like a linter for bounded `public-oss` mechanical subtasks.
- **Pattern B — Sequential Single-Window Handoff:** For an extended `$0` mechanical sprint, close or idle `agy`, open **one** `opencode` session in that terminal (auto-loads `AGENTS.md` and `build-once-gov` MCP tools `rfc_score` and `check_changeset`), and exit `opencode` (`/exit` or `Ctrl+C`) before resuming `agy`.

### End-of-Session Teardown Procedure

1. Exit your active interactive CLI (`Ctrl+C` or `/exit`) and confirm workspace `HANDOFF.md` captures open PRs and next steps.
2. Stop idle local background daemons (`gemini` CLI is stateless and exits automatically):

```bash
pkill -x ollama 2>/dev/null || true
opencode service stop 2>/dev/null || pkill -f "opencode serve" 2>/dev/null || true
pgrep -fl "ollama serve|opencode serve" || echo "Clean teardown: 0 daemons running"
```

---

## 2. Security-Plane AI Guardrails

Keep **`agy`** (`Planner` / high-effort `Executor`) for IAM policies, KMS cryptography, OAuth replay logic, and CDK stacks; offload docs, OpenAPI descriptions, and non-security unit tests to **`$0` `OpenCode`** (`opencode run -m opencode/deepseek-v4.1-flash-free "..."`) or **`Gemini CLI`**.

- **Never Weaken CDK IAM Assertions:** If `tests/cdkIamAssertions.test.ts` fails, tighten the IAM policy in `infra/roleFactory.ts`—never loosen the assertion.
- **Keep OpenAPI Synced:** Any route or envelope change in `src/router/` or `src/controllers/` must update `open-api.yaml` / `ott-open-api.yaml` in the same PR.
- **Never Run Live Cloud Deploys Unapproved:** AWS `cdk deploy` and IAM/KMS changes are strict **Zone 1** human-approved actions.

---

## Closing the Codebase Comprehension Gap (5 Anti-Atrophy Habits)

1. **Orient on the Spine Before Prompting:** Spend 3 minutes in [`CODEBASE_TOUR.md`](../../CODEBASE_TOUR.md) before opening a session so you direct the architectural boundary.
2. **Require Plain-English *What Changed & Why* (`RFC-001 Section 15.2.1`):** Never merge opaque diffs—verify problem, root cause, and invariant links in PR descriptions.
3. **Trace One Vertical Call Chain per Feature:** Follow one command or UI interaction from entrypoint -> contract/port -> implementation -> behavioral test.
4. **Own One Adversarial Sad-Path Probe:** Personally read or author at least one failure test (`403`, `409`, `exit 1`, malformed input, or focus trap) per PR.
5. **Enforce Single-Screen Modularity (`<= 150` LOC, `RFC-001 Section 7.5`):** Keep files readable on one screen with clear `Guard -> Setup -> Compute -> Return` phases.

---

## Where to Go Next

- **Status:** You have the single-entrypoint model, teardown commands, and security-plane AI guardrails.
- **Next Logical Steps:** [**⚡ Agent Setup →**](../agent-setup.md) &nbsp;·&nbsp; [**🧭 Codebase Tour →**](../../CODEBASE_TOUR.md) &nbsp;·&nbsp; [**← Docs Hub**](../README.md)
