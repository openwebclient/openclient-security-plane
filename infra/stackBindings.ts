import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cdk from 'aws-cdk-lib';
import type * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import type * as iam from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';
import { SHARED_LAMBDA_ENV_DEFAULTS } from './deploymentDefaults.ts';

/** Parameters for building the shared Lambda environment dictionary. */
export interface SharedLambdaEnvInput {
  readonly stage: string;
  readonly tableName: string;
  readonly signingKeyArn: string;
  readonly vaultKeyArn: string;
  readonly issuer?: string;
  readonly audience?: string;
  readonly verificationUri?: string;
  readonly cloudfrontDomain?: string;
  readonly cloudfrontKeyPairId?: string;
  readonly corsAllowOrigins?: ReadonlyArray<string>;
}

/** Resolves the compiled Lambda code asset root whether running from `src/` or `dist/`. */
export function resolveDefaultLambdaAssetPath(metaUrl: string = import.meta.url): string {
  const currentDir = path.dirname(fileURLToPath(metaUrl));
  const distRoot = path.resolve(currentDir, '..');
  if (fs.existsSync(path.join(distRoot, 'src', 'aws', 'lambdaEntrypoints.js'))) {
    return distRoot;
  }

  return path.resolve(distRoot, 'dist');
}

/** Builds the deterministic Lambda runtime environment variable map without hardcoding secrets. */
export function buildSharedLambdaEnv(input: SharedLambdaEnvInput): Record<string, string> {
  return {
    STAGE: input.stage,
    TABLE_NAME: input.tableName,
    SIGNING_KEY_ID: input.signingKeyArn,
    VAULT_KEY_ID: input.vaultKeyArn,
    ISSUER: input.issuer ?? `https://auth.${input.stage}.openclient.local`,
    AUDIENCE: input.audience ?? SHARED_LAMBDA_ENV_DEFAULTS.audience,
    VERIFICATION_URI: input.verificationUri ?? `https://app.${input.stage}.openclient.local/activate`,
    CLOUDFRONT_DOMAIN: input.cloudfrontDomain ?? `media.${input.stage}.openclient.local`,
    CLOUDFRONT_KEY_PAIR_ID: input.cloudfrontKeyPairId ?? SHARED_LAMBDA_ENV_DEFAULTS.cloudfrontKeyPairId,
    ...(input.corsAllowOrigins?.length ? { CORS_ALLOW_ORIGINS: input.corsAllowOrigins.join(',') } : {}),
  };
}

/** Filters undefined optional fields when forwarding stack props into `buildSharedLambdaEnv`. */
export function buildLambdaEnvFromStackProps(
  stage: string,
  tableName: string,
  signingKeyArn: string,
  vaultKeyArn: string,
  opts: {
    issuer?: string | undefined;
    audience?: string | undefined;
    verificationUri?: string | undefined;
    cloudfrontDomain?: string | undefined;
    cloudfrontKeyPairId?: string | undefined;
    corsAllowOrigins?: ReadonlyArray<string> | undefined;
  },
): Record<string, string> {
  return buildSharedLambdaEnv({
    stage,
    tableName,
    signingKeyArn,
    vaultKeyArn,
    ...(opts.issuer !== undefined ? { issuer: opts.issuer } : {}),
    ...(opts.audience !== undefined ? { audience: opts.audience } : {}),
    ...(opts.verificationUri !== undefined ? { verificationUri: opts.verificationUri } : {}),
    ...(opts.cloudfrontDomain !== undefined ? { cloudfrontDomain: opts.cloudfrontDomain } : {}),
    ...(opts.cloudfrontKeyPairId !== undefined ? { cloudfrontKeyPairId: opts.cloudfrontKeyPairId } : {}),
    ...(opts.corsAllowOrigins !== undefined ? { corsAllowOrigins: opts.corsAllowOrigins } : {}),
  });
}

/** Registers the CloudFormation outputs exposing API URL, API domain, and OIDC deploy role ARN. */
export function registerSecurityPlaneOutputs(
  scope: Construct,
  httpApi: apigwv2.HttpApi,
  deployRole: iam.IRole,
): void {
  new cdk.CfnOutput(scope, 'SecurityPlaneApiUrl', {
    value: httpApi.apiEndpoint,
    description: 'Base HTTPS endpoint of the Security Plane API Gateway HTTP API.',
  });
  new cdk.CfnOutput(scope, 'SecurityPlaneApiDomain', {
    value: cdk.Fn.select(2, cdk.Fn.split('/', httpApi.apiEndpoint)),
    description: 'Hostname of the Security Plane HTTP API for CloudFront HttpOrigin wiring.',
  });
  new cdk.CfnOutput(scope, 'GitHubOidcDeployRoleArn', {
    value: deployRole.roleArn,
    description: 'Least-privilege GitHub Actions OIDC deploy role ARN for passwordless main deploys.',
  });
}
