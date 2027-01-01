# Clean-Room Provenance and Author Attestation

- **Repository:** `openwebclient/openclient-security-plane`
- **Author:** Bradley Awodu (`@bbcawodu`)
- **Attestation Date:** `2027-01-01`
- **License:** MIT

## 1. Author Clean-Room Attestation

I, Bradley Awodu (`@bbcawodu`), attest that all original source code, IAM policies, AWS CDK constructs, token rotation handlers, concurrency-lease logic, tests, and documentation in this repository were conceived, designed, and authored independently by me using clean-room engineering practices. No proprietary source code, internal design documents, trade secrets, or non-public implementations belonging to any current or former employer, client, or third party were referenced, copied, or adapted.

## 2. Personal Hardware and Off-Duty Time Declaration

All work in this repository was performed exclusively on personally owned hardware, using personal accounts, personal software licenses, and personal network infrastructure, entirely during off-duty personal time. No corporate-issued laptops, workstations, cloud accounts, repositories, internal networks, or paid work hours of any current or former employer, client, or third party were used at any stage of development, testing, or publication.

## 3. Public-Specification Methodology

Every technical capability in `openclient-security-plane` is derived strictly from publicly available standards, open specifications, and vendor-documented public APIs, including:

- **OAuth & Cryptographic Standards:** IETF RFC 8628 (OAuth 2.0 Device Authorization Grant), IETF RFC 7515 (JSON Web Signature / JWS), OAuth 2.1 draft security best practices, and OpenAPI 3.1 contract specifications.
- **Public Cloud & IAM Documentation:** Publicly documented AWS IAM least-privilege policy semantics, AWS KMS asymmetric/HMAC signing APIs, Amazon DynamoDB conditional writes and TTL streams, Amazon SNS, and AWS CDK constructs.

All wire protocols, replay-protection state machines, and CDK assertions were implemented from scratch against these public specifications and verified using local contract and wire-protocol test suites.

## 4. Zero Confidential Information Statement

This repository contains zero confidential, proprietary, or restricted information of any current or former employer, client, or third party. All cryptographic keys in tests, account placeholders, device codes, and OpenAPI examples are synthetic and ephemeral. No production credentials, internal endpoints, customer data, or non-public security policies exist anywhere in the commit history or working tree.

## 5. Dependency and License Provenance

All third-party runtime and development dependencies are resolved exclusively from the public npm registry under permissive open-source licenses compatible with this repository's MIT license. No private or proprietary security libraries or registries are required to build, synthesize, or test the service.

## 6. CI Hygiene Verification

Every change in this repository is gated by automated local and continuous-integration checks, including strict TypeScript compilation, RFC-001 governance linting (`lint`, `quality:check`), CDK IAM assertion tests (`test:cdk`), wire-protocol integration tests (`test:wire`), and coverage-gated unit tests.

## 7. Developer Certificate of Origin (DCO 1.1)

By contributing to this repository, the author certifies under the Developer Certificate of Origin, Version 1.1 (`https://developercertificate.org/`):

1. The contribution was created in whole or in part by me and I have the right to submit it under the open-source license indicated in the file.
2. The contribution is based upon previous work that, to the best of my knowledge, is covered under an appropriate open-source license and I have the right under that license to submit that work with modifications.
3. The contribution was provided directly to me by some other person who certified (1) or (2), and I have not modified it.
4. I understand and agree that this project and the contribution are public and that a record of the contribution is maintained indefinitely.

## 8. Non-Affiliation Notice

This repository is an independent personal open-source project. It is not endorsed by, sponsored by, or affiliated with any current or former employer, client, or third party, nor with any cloud provider or identity vendor.
