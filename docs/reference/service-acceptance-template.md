<div align="center">

# Service Acceptance Template & Verification Floor

**`openclient-security-plane` — OpenAPI-first client, CloudWatch alarms-as-code, `>=90%` handler branch coverage, and `p95` latency budgets**

[<kbd>&nbsp;Reference Home&nbsp;</kbd>](./README.md) [<kbd>&nbsp;Testing & CI&nbsp;</kbd>](../how-to/testing-and-ci.md) [<kbd>&nbsp;OpenAPI 3.1&nbsp;</kbd>](../../open-api.yaml)

</div>

## Purpose

`service-acceptance-template` establishes a reusable, fail-closed verification floor for backend security, identity, session, configuration, and telemetry services:

1. **OpenAPI 3.1 Contract Parity (`0 drift`)**: Verifies every router route matches `open-api.yaml`.
2. **OpenAPI-First Generated Client**: Exercises `/healthz`, `/.well-known/jwks.json`, and `/v1/ops/acceptance/floor` via `createGeneratedAcceptanceClient`.
3. **Storage & Wire Integration**: Validates DynamoDB/wire-protocol execution with zero wildcard IAM (`RFC-003-NO-WILDCARD-IAM`).
4. **Handler Branch Coverage (`>= 90%`)**: Enforces handler branch coverage floor.
5. **CloudWatch Alarms-as-Code**: Verifies `SecurityPlaneStack` synthesizes `AWS::CloudWatch::Alarm` resources for API 5xx, Lambda errors, OAuth refresh DLQ depth, and DynamoDB system errors.
6. **Load Latency Budgets**: Enforces `p95 <= 200ms` for CRUD (`POST /v1/device-auth/start`) and `p95 <= 80ms` for entitlement/read (`GET /v1/ops/acceptance/floor`) with `0%` error rate.

## Configuration & Precedence

Precedence order (highest wins):

1. Explicit `resolveAcceptancePolicy(overrides, env)` arguments
2. Allowlisted environment variables (`ACCEPTANCE_SERVICE_NAME`, `ACCEPTANCE_MIN_BRANCH_COV`, `ACCEPTANCE_CRUD_P95_MS`, `ACCEPTANCE_ENTITLEMENT_P95_MS`, `ACCEPTANCE_TARGET_RPS`, `ACCEPTANCE_MAX_ERROR_RATE_PCT`, `ACCEPTANCE_ENFORCE_ALARMS`, `ACCEPTANCE_ENFORCE_OPENAPI`, `ACCEPTANCE_ENFORCE_IAM`)
3. `DEFAULT_ACCEPTANCE_POLICY` (`schemaVersion: "1.0.0"`)

Invalid values fail closed with `AcceptanceValidationError` (`INVALID_ACCEPTANCE_CONFIG`).

## CLI & Programmatic Usage

Run the local verification floor:

```bash
npm run test:acceptance
```

Emit deterministic CSV to a file:

```bash
node scripts/run-service-acceptance.ts --format csv --out /tmp/acceptance-report.csv
```

Query the live policy floor endpoint:

```bash
curl -s http://127.0.0.1:4190/v1/ops/acceptance/floor
```

## Schema Versioning & Rollback

- Reports include `schemaVersion: "1.0.0"` validated against `ACCEPTANCE_REPORT_SCHEMA` (JSON Schema Draft 2020-12).
- Minor/additive fields preserve `1.x.y` compatibility; breaking changes bump the major version and fail validation in `validateAcceptanceReportStructure`.
- **Rollback**: Remove `createSecurityPlaneAlarms` from `infra/securityPlaneStack.ts` and revert the `GET /v1/ops/acceptance/floor` route if needed; no DynamoDB schema migrations are required.
