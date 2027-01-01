## PR Checklist

- [ ] **Overview Added**
- [ ] **Description Write-up Completed** (decisions, investigations, and rejected approaches)
- [ ] **Testing Instructions Added** (Happy Path and Sad Path verification steps)
- [ ] **Unit, CDK IAM Assertion & Wire-Protocol Tests Updated** (`npm test`)
- [ ] **RFC-001 v2.1 AST Lint & Publish-Safety Gate Passed**

## Linked Issue / Ticket

Closes #<number>

## Overview

<!-- Concise summary of the security, IAM, or control-plane change. -->

## Description

<!-- Why this change is needed, investigations performed, rejected alternatives, and IAM blast-radius impact. -->

## Reviewer Roles

- **Major Reviewer:** `@handle` — Verify security invariants, IAM least-privilege policies, and live/wire verification paths.
- **Minor Reviewer:** `@handle` — Verify RFC-001 v2.1 compliance, readability, and test coverage.

## Testing Instructions

### Happy Paths to Verify
1. Run `npm run typecheck && npm run lint && npm test && npm run quality:check`.
2. Verify JWKS, RFC 8628 activation, playback lease minting, and OAuth vault encryption against the local wire server (`npm run dev:server`) or deployed stage (`SECURITY_PLANE_LIVE_URL`).

### Sad Paths / Edge Cases to Verify
1. Verify refresh-token replay triggers `401 TOKEN_REUSE_REVOKED` and revokes the entire token family.
2. Verify exceeding concurrent stream cap returns `429 BEX-STREAM-LIMIT-REACHED`.
3. Verify `npm run test:cdk` fails if any IAM policy introduces wildcard actions/resources or crosses KMS/DynamoDB boundaries.

## Operational Readiness Checklist

- [ ] Zero wildcard IAM actions (`*` / `service:*`) or resources (`*`) in synthesized CloudFormation.
- [ ] Zero secrets, private keys, or PII logged in structured audit events.
- [ ] Backward compatibility & rollback plan documented for any OpenAPI or DynamoDB schema change.
- [ ] **AI-Assisted Review & Verification (`RFC-004`):** Any AI-assisted code was reviewed line-by-line by the PR author, verified post-edit, and contains zero leaked secrets, fabricated claims, or placeholder stubs.
