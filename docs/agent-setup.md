<div align="center">

# Agent Setup — `openclient-security-plane` (`public-oss`)

**One-shot AI setup for the zero-trust AWS serverless auth plane (`KMS ES256`, `OAuth 2.1`, `dynamodb:LeadingKeys`, `CDK IAM` assertions).**

[![Preset: backend-service](https://img.shields.io/badge/Governance-backend--service-0ea5e9.svg)](#2-security-plane-invariants)
[![MCP Floor](https://img.shields.io/badge/MCP%20Budget-%3C%3D600%20Tokens-22c55e.svg)](#1-one-block-stdio-mcp-wiring)

**Jump to:** &nbsp; [**← Docs Hub**](./README.md) &nbsp;·&nbsp; [**🤖 AI Operator Playbook →**](./how-to/ai-assisted-development.md) &nbsp;·&nbsp; [**🧪 Local Wire Lab →**](./tutorials/01-local-wire-server-and-device-auth-lab.md)

</div>

## 1. One-Block Stdio MCP Wiring
```json
{
  "mcpServers": {
    "build-once-gov": {
      "command": "npx",
      "args": ["--yes", "@build-once-spa/governance", "mcp", "--task-class", "cloud-iam-or-ci"]
    }
  }
}
```

## 2. Security-Plane Invariants
- **Zero Private Keys in Runtime:** Use `KmsCryptoProvider` (asymmetric KMS in AWS, ephemeral P-256 locally); never persist raw PEM keys or wildcard IAM (`*`).
- **Dual-Mode Tests Required:** Run `npm run typecheck && npm run lint && npm test && npm run test:coverage:gate` (unit + `test:cdk` IAM assertions + `test:wire` protocol server).
- **Zone 1 Gate:** Never deploy to live AWS, mutate IAM/KMS stacks, push to `main`, or merge PRs without explicit human approval.

End of setup file.
