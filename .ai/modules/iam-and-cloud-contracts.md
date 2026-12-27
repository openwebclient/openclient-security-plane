---
description: Zero-trust IAM roles, DynamoDB LeadingKeys partitions, split KMS keys, OIDC boundaries, and CDK synthesis
---
# IAM, KMS & Cloud Infrastructure Contracts

- **Zero Wildcards (`MUST`):** Every IAM statement in `infra/roleFactory.ts`, `infra/iamPolicies.ts`, and `infra/oidcPolicyStatements.ts` must specify explicit actions and scoped ARNs.
- **Partition Locks (`MUST`):** DynamoDB policies must bind `ForAllValues:StringLike` + `Null: false` on `dynamodb:LeadingKeys` per function blast radius.
- **Split KMS Keys (`MUST`):** Asymmetric P-256 (`ECC_NIST_P256`) signs JWTs/CloudFront cookies (`kms:Sign`); symmetric rotated key encrypts OAuth vault envelopes (`kms:Encrypt` / `kms:Decrypt`) and SNS/SQS queues.
- **Denial-of-Wallet Bounds (`MUST`):** Pay-per-request DynamoDB, ARM64 Node 24 Lambdas with reserved concurrency caps (`25`), API Gateway throttling (`100` RPS / `200` burst), SQS DLQ, and zero NAT Gateways.
- **Composition-Root Defaults (`MUST`):** `infra/deploymentDefaults.ts` and `infra/bin/app.ts` own repository-specific IDs, stack prefixes, and CORS origin allowlists; reusable stacks require explicit injection.
