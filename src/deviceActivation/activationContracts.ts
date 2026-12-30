import type {
  DEVICE_ACTIVATION_SCHEMA_VERSION,
  DeviceActivationPolicy,
  SignedQrActivationToken,
} from './activationTypes.ts';

/** Input for initiating a hardened device activation challenge. */
export interface StartHardenedActivationInput {
  readonly deviceId: string;
  readonly clientClass?: string | undefined;
  readonly clientIp?: string | undefined;
  readonly deviceFingerprint?: string | Readonly<Record<string, unknown>> | undefined;
  readonly ttlSec?: number | undefined;
  readonly policy?: Partial<DeviceActivationPolicy> | undefined;
}

/** Result returned when starting a hardened device activation challenge. */
export interface HardenedDeviceActivationResult {
  readonly schemaVersion: typeof DEVICE_ACTIVATION_SCHEMA_VERSION;
  readonly challengeId: string;
  readonly deviceCode: string;
  readonly userCode: string;
  readonly verificationUri: string;
  readonly verificationUriComplete: string;
  readonly qrToken: SignedQrActivationToken;
  readonly deviceId: string;
  readonly clientClass: string;
  readonly fingerprintHash?: string | undefined;
  readonly status: 'PENDING' | 'APPROVED' | 'DENIED' | 'REVOKED' | 'CONSUMED';
  readonly expiresAtEpochSec: number;
  readonly intervalSec: number;
}

/** Input for verifying and consuming a signed QR activation payload. */
export interface VerifyQrActivationInput {
  readonly qrToken: SignedQrActivationToken;
  readonly clientIp?: string | undefined;
  readonly deviceFingerprint?: string | Readonly<Record<string, unknown>> | undefined;
  readonly policy?: Partial<DeviceActivationPolicy> | undefined;
}

/** Result of verifying and consuming a signed QR activation payload. */
export interface QrVerificationResult {
  readonly schemaVersion: typeof DEVICE_ACTIVATION_SCHEMA_VERSION;
  readonly valid: boolean;
  readonly challengeId: string;
  readonly deviceId: string;
  readonly userCode: string;
  readonly verifiedAtEpochSec: number;
}

/** Input for explicitly revoking a pending or approved device activation challenge. */
export interface RevokeDeviceActivationInput {
  readonly challengeId?: string | undefined;
  readonly deviceCode?: string | undefined;
  readonly userCode?: string | undefined;
  readonly reason?: string | undefined;
  readonly clientIp?: string | undefined;
}

/** Result returned after revoking a device activation challenge. */
export interface RevokeDeviceActivationResult {
  readonly schemaVersion: typeof DEVICE_ACTIVATION_SCHEMA_VERSION;
  readonly challengeId: string;
  readonly deviceId: string;
  readonly status: 'REVOKED';
  readonly revokedAtEpochSec: number;
  readonly reason: string;
}
