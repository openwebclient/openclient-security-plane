# Security Policy

## Threat Model & Reporting
- Never commit secrets, `.env` files, private PEM keys, or static cloud credentials.
- Report vulnerabilities with a clear, human-validated reproduction against the local wire server or synthesized CDK template.
- All production JWT/CloudFront signing operations delegate to AWS KMS `kms:Sign` (zero private key material in Lambda runtime memory), and CI deployments use GitHub Actions OIDC with an explicit IAM Permission Boundary.
