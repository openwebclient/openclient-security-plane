/** Cloud runtime providers capable of hosting the OpenClient Security & OTT Control Plane (RFC-003 §2.7). */
export type CloudRuntimeProvider =
  | 'aws'
  | 'gcp'
  | 'heroku'
  | 'cloudflare'
  | 'self-hosted'
  | 'local';

/** Vendor-neutral control-plane resource lifecycle and throttling contract. */
export interface CloudSecurityPlaneSpec {
  readonly stage: string;
  readonly provider?: CloudRuntimeProvider;
  readonly logRetentionDays?: number;
  readonly keyDeletionWindowDays?: number;
  readonly dlqRetentionDays?: number;
  readonly maxConcurrency?: number;
  readonly retainStatefulData?: boolean;
}

/** Normalized free-tier-aware defaults applied across cloud IaC adapters. */
export interface ResolvedCloudSecurityPolicy {
  readonly stage: string;
  readonly provider: CloudRuntimeProvider;
  readonly isProduction: boolean;
  readonly logRetentionDays: number;
  readonly keyDeletionWindowDays: number;
  readonly dlqRetentionDays: number;
  readonly maxConcurrency: number;
  readonly retainStatefulData: boolean;
}

/** Primitive service mapping for running the control-plane ports on any cloud provider. */
export interface CloudControlPlaneBindings {
  readonly kvStore: string;
  readonly signer: string;
  readonly vaultCipher: string;
  readonly pubSubAndDlq: string;
  readonly computeEdge: string;
}

/** Reference provider mapping for vendor-neutral RFC-003 control-plane ports. */
export const CLOUD_CONTROL_PLANE_MAP: Readonly<
  Record<CloudRuntimeProvider, CloudControlPlaneBindings>
> = Object.freeze({
  aws: {
    kvStore: 'DynamoDB Single-Table (LeadingKeys ABAC + TTL)',
    signer: 'AWS KMS ECC_NIST_P256 (kms:Sign)',
    vaultCipher: 'AWS KMS Symmetric Key (Rotated)',
    pubSubAndDlq: 'DynamoDB Stream -> SNS -> SQS DLQ',
    computeEdge: 'API Gateway HTTP API v2 + ARM64 Lambda',
  },
  gcp: {
    kvStore: 'Cloud Firestore / Memorystore (IAM + TTL)',
    signer: 'GCP Cloud KMS Asymmetric Sign (EC_SIGN_P256)',
    vaultCipher: 'GCP Cloud KMS Symmetric Key (Rotated)',
    pubSubAndDlq: 'Eventarc / Cloud Pub/Sub + Dead-Letter Topic',
    computeEdge: 'Cloud Run / Cloud Functions + API Gateway',
  },
  heroku: {
    kvStore: 'Heroku Postgres / Key-Value Store (TTL)',
    signer: 'Vault Transit / Cloud HSM Signer',
    vaultCipher: 'Vault Transit / Envelope AES-256-GCM',
    pubSubAndDlq: 'Redis Streams / Worker Dyno + DLQ',
    computeEdge: 'Heroku Web Dyno + Automated TLS',
  },
  cloudflare: {
    kvStore: 'Cloudflare KV / Durable Objects (TTL)',
    signer: 'WebCrypto / External HSM Signer',
    vaultCipher: 'Cloudflare Secrets + Envelope Cipher',
    pubSubAndDlq: 'Cloudflare Queues + Dead-Letter Queue',
    computeEdge: 'Cloudflare Workers HTTP Router',
  },
  'self-hosted': {
    kvStore: 'PostgreSQL / Redis with TTL',
    signer: 'HashiCorp Vault Transit / Local HSM',
    vaultCipher: 'HashiCorp Vault Transit Key',
    pubSubAndDlq: 'RabbitMQ / BullMQ + Dead-Letter Queue',
    computeEdge: 'Node.js HTTP Server + Caddy TLS',
  },
  local: {
    kvStore: 'In-Memory Partitioned Store',
    signer: 'Ephemeral Local EC P-256 Signer',
    vaultCipher: 'Local AES-256-GCM Envelope Cipher',
    pubSubAndDlq: 'In-Process Event Dispatch',
    computeEdge: 'Node.js Local Wire Server (127.0.0.1)',
  },
});

/** Resolves free-tier-aware retention and teardown bounds for any target cloud provider. */
export function resolveCloudSecurityDefaults(
  spec: CloudSecurityPlaneSpec,
): ResolvedCloudSecurityPolicy {
  const isProduction = ['prd', 'prod', 'production'].includes(spec.stage.toLowerCase());

  return Object.freeze({
    stage: spec.stage,
    provider: spec.provider ?? 'aws',
    isProduction,
    logRetentionDays: spec.logRetentionDays ?? (isProduction ? 30 : 7),
    keyDeletionWindowDays: spec.keyDeletionWindowDays ?? (isProduction ? 30 : 7),
    dlqRetentionDays: spec.dlqRetentionDays ?? (isProduction ? 14 : 4),
    maxConcurrency: spec.maxConcurrency ?? 25,
    retainStatefulData: spec.retainStatefulData ?? isProduction,
  });
}
