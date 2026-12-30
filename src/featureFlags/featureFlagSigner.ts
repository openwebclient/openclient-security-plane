import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { sha256Hex, signJwt, verifyJwt } from '#src/crypto/tokenUtils';
import type { SecurityPlaneConfig } from '#src/types/config';
import {
  FEATURE_FLAG_SCHEMA_VERSION,
  type BundleVerificationResult,
  type EvaluatedFlagResult,
  type ReleaseChannel,
  type RemoteConfigSnapshot,
  type SignedConfigBundle,
} from './featureFlagTypes.ts';

/** Serializes any JSON-compatible value with deterministically sorted object keys. */
export function canonicalizeConfigJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeConfigJson(item)).join(',')}]`;
  }

  const entries = Object.entries(value)
    .filter(([, val]) => val !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));

  const body = entries
    .map(([key, val]) => `${JSON.stringify(key)}:${canonicalizeConfigJson(val)}`)
    .join(',');

  return `{${body}}`;
}

export function computeBundleDigest(
  releaseChannel: ReleaseChannel,
  flags: Readonly<Record<string, EvaluatedFlagResult>>,
  configs: Readonly<Record<string, RemoteConfigSnapshot>>,
): string {
  return sha256Hex(canonicalizeConfigJson({ releaseChannel, flags, configs }));
}

/** Parameters required to sign an evaluated feature-flag and remote-config bundle. */
export interface SignBundleParams {
  readonly config: SecurityPlaneConfig;
  readonly crypto: KmsCryptoProvider;
  readonly releaseChannel: ReleaseChannel;
  readonly flags: Readonly<Record<string, EvaluatedFlagResult>>;
  readonly configs: Readonly<Record<string, RemoteConfigSnapshot>>;
  readonly nowEpochSec: number;
  readonly ttlSec: number;
}

/** Signs an evaluated feature-flag and remote-config snapshot with the asymmetric KMS key. */
export async function signConfigBundle(params: SignBundleParams): Promise<SignedConfigBundle> {
  const digestSha256 = computeBundleDigest(params.releaseChannel, params.flags, params.configs);
  const expiresAtEpochSec = params.nowEpochSec + params.ttlSec;

  const signatureJwt = await signJwt(
    {
      iss: params.config.issuer,
      aud: params.config.audience,
      sub: `config-bundle:${params.releaseChannel}`,
      channel: params.releaseChannel,
      digestSha256,
      iat: params.nowEpochSec,
      exp: expiresAtEpochSec,
    },
    params.crypto,
  );

  return Object.freeze({
    schemaVersion: FEATURE_FLAG_SCHEMA_VERSION,
    issuedAtEpochSec: params.nowEpochSec,
    expiresAtEpochSec,
    releaseChannel: params.releaseChannel,
    flags: params.flags,
    configs: params.configs,
    digestSha256,
    signatureJwt,
    keyId: params.crypto.signingKeyId,
  });
}

/** Verifies the KMS signature, issuer/audience, expiry, and canonical SHA-256 digest of a `SignedConfigBundle`. */
export async function verifySignedConfigBundle(
  bundle: SignedConfigBundle,
  crypto: KmsCryptoProvider,
  config: SecurityPlaneConfig,
  nowEpochSec: number,
): Promise<BundleVerificationResult> {
  const expectedDigest = computeBundleDigest(bundle.releaseChannel, bundle.flags, bundle.configs);
  if (expectedDigest !== bundle.digestSha256) {
    return Object.freeze({
      valid: false,
      reason: 'DIGEST_MISMATCH',
      digestSha256: expectedDigest,
      releaseChannel: bundle.releaseChannel,
    });
  }

  const verified = await verifyJwt(bundle.signatureJwt, crypto, nowEpochSec);
  if (!verified) {
    return Object.freeze({
      valid: false,
      reason: 'SIGNATURE_INVALID_OR_EXPIRED',
      digestSha256: expectedDigest,
      releaseChannel: bundle.releaseChannel,
    });
  }

  const jwtIssuer = verified.claims['iss'];
  const jwtAudience = verified.claims['aud'];
  const jwtDigest = verified.claims['digestSha256'];
  const jwtChannel = verified.claims['channel'];

  if (
    jwtIssuer !== config.issuer ||
    jwtAudience !== config.audience ||
    jwtDigest !== expectedDigest ||
    jwtChannel !== bundle.releaseChannel
  ) {
    return Object.freeze({
      valid: false,
      reason: 'CLAIM_MISMATCH',
      digestSha256: expectedDigest,
      releaseChannel: bundle.releaseChannel,
    });
  }

  return Object.freeze({
    valid: true,
    keyId: verified.header.kid,
    digestSha256: expectedDigest,
    releaseChannel: bundle.releaseChannel,
  });
}
