import * as iam from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';
import { buildDynamoPartitionPolicy, buildKmsScopedPolicy, createScopedLambdaRole } from './iamPolicies.ts';

const KMS_SIGNING_KEY_ACTIONS = Object.freeze(['kms:Sign', 'kms:Verify', 'kms:GetPublicKey'] as const);

/**
 * Resource ARNs injected when assembling per-function least-privilege Lambda roles.
 */
export interface SecurityPlaneRoleArns {
  prefix: string;
  tableArn: string;
  signingKeyArn: string;
  vaultKeyArn: string;
  refreshTopicArn: string;
}

/**
 * Isolated per-function IAM roles enforcing strict DynamoDB `LeadingKeys` and split KMS blast radius.
 */
export interface SecurityPlaneRoles {
  readonly deviceAuthRole: iam.Role;
  readonly playbackLeaseRole: iam.Role;
  readonly oauthVaultRole: iam.Role;
  readonly oauthRefreshWorkerRole: iam.Role;
  readonly ottEdgeRole: iam.Role;
  readonly opsSignalsRole: iam.Role;
  readonly featureFlagsRole: iam.Role;
  readonly profilePrefsRole: iam.Role;
  readonly ingestIntakeRole: iam.Role;
}

/**
 * Provisions four distinct least-privilege Lambda IAM roles with zero wildcard actions or resources.
 */
export function createSecurityPlaneRoles(scope: Construct, arns: SecurityPlaneRoleArns): SecurityPlaneRoles {
  const deviceAuthRole = createScopedLambdaRole(scope, 'DeviceAuthRole', {
    functionName: `${arns.prefix}-device-auth`,
    description: 'Least-privilege role for RFC 8628 device activation, hardening, and OAuth 2.1 token rotation.',
    statements: [
      buildDynamoPartitionPolicy(
        arns.tableArn,
        ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query', 'dynamodb:DeleteItem'],
        ['DEVICE#*', 'USERCODE#*', 'TOKEN#*', 'RATE_LIMIT#*', 'QR_NONCE#*', 'ACTIVATION_AUDIT#*'],
      ),
      buildKmsScopedPolicy(arns.signingKeyArn, KMS_SIGNING_KEY_ACTIONS),
    ],
  });

  const playbackLeaseRole = createScopedLambdaRole(scope, 'PlaybackLeaseRole', {
    functionName: `${arns.prefix}-playback-lease`,
    description: 'Least-privilege role for stream concurrency leases and playback edge signing.',
    statements: [
      buildDynamoPartitionPolicy(
        arns.tableArn,
        ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query', 'dynamodb:DeleteItem'],
        ['LEASE#*'],
      ),
      buildKmsScopedPolicy(arns.signingKeyArn, KMS_SIGNING_KEY_ACTIONS),
    ],
  });

  const oauthVaultRole = createScopedLambdaRole(scope, 'OAuthVaultRole', {
    functionName: `${arns.prefix}-oauth-vault`,
    description: 'Least-privilege role for KMS-encrypted OAuth vault storage and status.',
    statements: [
      buildDynamoPartitionPolicy(arns.tableArn, ['dynamodb:GetItem', 'dynamodb:PutItem'], ['VAULT#*']),
      buildKmsScopedPolicy(arns.vaultKeyArn, ['kms:Encrypt']),
    ],
  });

  const oauthRefreshWorkerRole = createScopedLambdaRole(scope, 'OAuthRefreshWorkerRole', {
    functionName: `${arns.prefix}-oauth-refresh-worker`,
    description: 'Least-privilege async worker role for TTL-triggered OAuth refresh and corrupt-token deletion.',
    statements: [
      buildDynamoPartitionPolicy(
        arns.tableArn,
        ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:DeleteItem'],
        ['VAULT#*'],
      ),
      buildKmsScopedPolicy(arns.vaultKeyArn, ['kms:Encrypt', 'kms:Decrypt']),
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ['sns:Publish'],
        resources: [arns.refreshTopicArn],
      }),
    ],
  });

  const ottEdgeRole = createScopedLambdaRole(scope, 'OttEdgeRole', {
    functionName: `${arns.prefix}-ott-edge`,
    description: 'Least-privilege role for thin DynamoDB-backed OTT profiles, catalog, watchlist, and playback.',
    statements: [
      buildDynamoPartitionPolicy(
        arns.tableArn,
        ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query', 'dynamodb:DeleteItem'],
        ['OTT_CATALOG#*', 'OTT_USER#*'],
      ),
      buildKmsScopedPolicy(arns.signingKeyArn, KMS_SIGNING_KEY_ACTIONS),
    ],
  });

  const opsSignalsRole = createScopedLambdaRole(scope, 'OpsSignalsRole', {
    functionName: `${arns.prefix}-ops-signals`,
    description: 'Zero-data-access role for CloudWatch EMF operational signals ingestion (no DynamoDB or KMS).',
    statements: [],
  });

  const featureFlagsRole = createScopedLambdaRole(scope, 'FeatureFlagsRole', {
    functionName: `${arns.prefix}-feature-flags`,
    description: 'Least-privilege role for feature flags, remote config, audit trail, and KMS-signed config bundles.',
    statements: [
      buildDynamoPartitionPolicy(
        arns.tableArn,
        ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query'],
        ['FEATURE_FLAG#*', 'REMOTE_CONFIG#*', 'FEATURE_AUDIT#*'],
      ),
      buildKmsScopedPolicy(arns.signingKeyArn, KMS_SIGNING_KEY_ACTIONS),
    ],
  });

  const profilePrefsRole = createScopedLambdaRole(scope, 'ProfilePrefsRole', {
    functionName: `${arns.prefix}-profile-prefs`,
    description: 'Least-privilege role for multi-profile CRUD, parental-ratings PIN, and preference sync.',
    statements: [
      buildDynamoPartitionPolicy(
        arns.tableArn,
        ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query', 'dynamodb:DeleteItem'],
        ['PROFILE#*', 'PREFS#*'],
      ),
    ],
  });

  const ingestIntakeRole = createScopedLambdaRole(scope, 'IngestIntakeRole', {
    functionName: `${arns.prefix}-ingest-intake`,
    description: 'Least-privilege role for idempotent ingestion intake, presigned upload, and manifest verification.',
    statements: [
      buildDynamoPartitionPolicy(
        arns.tableArn,
        ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:UpdateItem'],
        ['INGEST_IDEM#*', 'INGEST_ASSET#*'],
      ),
    ],
  });

  return { deviceAuthRole, playbackLeaseRole, oauthVaultRole, oauthRefreshWorkerRole, ottEdgeRole, opsSignalsRole, featureFlagsRole, profilePrefsRole, ingestIntakeRole };
}
