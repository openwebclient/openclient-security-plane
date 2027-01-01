import type { SecurityAuditSeverity } from '#src/constants/security';

/** Canonical schema version for all serialized `device-activation-hardening` contracts. */
export const DEVICE_ACTIVATION_SCHEMA_VERSION = '1.0.0' as const;

/** Hardening bounds and default rate-limit windows for device activation. */
export const DEVICE_ACTIVATION_LIMITS = Object.freeze({
  defaultCodeTtlSec: 300,
  minCodeTtlSec: 30,
  maxCodeTtlSec: 1800,
  defaultQrTtlSec: 300,
  defaultRateLimitWindowSec: 60,
  defaultMaxIpAttemptsPerWindow: 20,
  defaultMaxDeviceAttemptsPerWindow: 10,
  maxFingerprintLength: 512,
  maxAuditEntriesPerChallenge: 50,
} as const);

/** Configurable rate-limit and TTL policy for device activation hardening. */
export interface DeviceActivationPolicy {
  readonly codeTtlSec: number;
  readonly qrTtlSec: number;
  readonly rateLimitWindowSec: number;
  readonly maxIpAttemptsPerWindow: number;
  readonly maxDeviceAttemptsPerWindow: number;
  readonly requireFingerprint: boolean;
}

/** Default production-safe device activation hardening policy. */
export const DEFAULT_DEVICE_ACTIVATION_POLICY: DeviceActivationPolicy = Object.freeze({
  codeTtlSec: DEVICE_ACTIVATION_LIMITS.defaultCodeTtlSec,
  qrTtlSec: DEVICE_ACTIVATION_LIMITS.defaultQrTtlSec,
  rateLimitWindowSec: DEVICE_ACTIVATION_LIMITS.defaultRateLimitWindowSec,
  maxIpAttemptsPerWindow: DEVICE_ACTIVATION_LIMITS.defaultMaxIpAttemptsPerWindow,
  maxDeviceAttemptsPerWindow: DEVICE_ACTIVATION_LIMITS.defaultMaxDeviceAttemptsPerWindow,
  requireFingerprint: false,
});

/** Normalized SHA-256 device fingerprint binding metadata. */
export interface DeviceFingerprintBinding {
  readonly fingerprintHash: string;
  readonly algorithm: 'sha256';
  readonly normalizedKeys: ReadonlyArray<string>;
}

/** Canonical QR activation payload signed with ES256 and bound to a single-use nonce. */
export interface QrActivationPayload {
  readonly schemaVersion: typeof DEVICE_ACTIVATION_SCHEMA_VERSION;
  readonly challengeId: string;
  readonly deviceId: string;
  readonly userCode: string;
  readonly nonce: string;
  readonly fingerprintHash?: string | undefined;
  readonly issuedAtEpochSec: number;
  readonly expiresAtEpochSec: number;
  readonly verificationUri: string;
}

/** Signed QR activation token with deterministic canonical JSON and ES256 signature. */
export interface SignedQrActivationToken {
  readonly schemaVersion: typeof DEVICE_ACTIVATION_SCHEMA_VERSION;
  readonly payload: QrActivationPayload;
  readonly canonicalPayload: string;
  readonly signature: string;
  readonly alg: 'ES256';
  readonly kid: string;
}

/** Structured activation audit action taxonomy (never includes raw codes or secrets). */
export const ACTIVATION_AUDIT_ACTIONS = Object.freeze({
  CHALLENGE_STARTED: 'CHALLENGE_STARTED',
  QR_GENERATED: 'QR_GENERATED',
  QR_VERIFIED: 'QR_VERIFIED',
  CHALLENGE_APPROVED: 'CHALLENGE_APPROVED',
  CHALLENGE_DENIED: 'CHALLENGE_DENIED',
  CODE_EXCHANGED: 'CODE_EXCHANGED',
  CHALLENGE_REVOKED: 'CHALLENGE_REVOKED',
  FINGERPRINT_MISMATCH: 'FINGERPRINT_MISMATCH',
  RATE_LIMITED: 'RATE_LIMITED',
  REPLAY_REJECTED: 'REPLAY_REJECTED',
} as const);

/** Structured activation audit action taxonomy (never includes raw codes or secrets). */
export type ActivationAuditAction =
  (typeof ACTIVATION_AUDIT_ACTIONS)[keyof typeof ACTIVATION_AUDIT_ACTIONS];

const ACTIVATION_AUDIT_ACTION_SET: ReadonlySet<unknown> = new Set(
  Object.values(ACTIVATION_AUDIT_ACTIONS),
);

/** Runtime type guard for `ActivationAuditAction`. */
export const isActivationAuditAction = (value: unknown): value is ActivationAuditAction =>
  ACTIVATION_AUDIT_ACTION_SET.has(value);

/** Persisted activation audit event (zero raw codes, secrets, or raw IP addresses). */
export interface ActivationAuditEntry {
  readonly schemaVersion: typeof DEVICE_ACTIVATION_SCHEMA_VERSION;
  readonly auditId: string;
  readonly challengeId: string;
  readonly deviceId: string;
  readonly action: ActivationAuditAction;
  readonly severity: SecurityAuditSeverity;
  readonly actorIpHash?: string | undefined;
  readonly fingerprintHash?: string | undefined;
  readonly timestamp: string;
  readonly correlationId: string;
  readonly reason?: string | undefined;
}

/** Per-IP or per-device rate-limit evaluation outcome. */
export interface RateLimitDecision {
  readonly allowed: boolean;
  readonly scope: 'ip' | 'device';
  readonly limit: number;
  readonly remaining: number;
  readonly retryAfterSeconds: number;
  readonly resetAtEpochSec: number;
}
