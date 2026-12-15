<div align="center">

# Security Policy

**OpenClient Security Plane — Zero-trust KMS signing, GitHub OIDC boundaries & responsible vulnerability reporting**

[<kbd>&nbsp;README&nbsp;</kbd>](./README.md) [<kbd>&nbsp;Codebase Tour&nbsp;</kbd>](./CODEBASE_TOUR.md) [<kbd>&nbsp;Demo&nbsp;</kbd>](./DEMO.md) [<kbd>&nbsp;Contributing&nbsp;</kbd>](./CONTRIBUTING.md) [<kbd>&nbsp;Code of Conduct&nbsp;</kbd>](./CODE_OF_CONDUCT.md)

</div>

---

## Threat Model & Reporting
- Never commit secrets, `.env` files, private PEM keys, or static cloud credentials.
- Report vulnerabilities with a clear, human-validated reproduction against the local wire server or synthesized CDK template.
- All production JWT/CloudFront signing operations delegate to AWS KMS `kms:Sign` (zero private key material in Lambda runtime memory), and CI deployments use GitHub Actions OIDC with an explicit IAM Permission Boundary.
