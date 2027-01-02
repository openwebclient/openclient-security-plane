import crypto from 'node:crypto';
import { WHITESPACE_RUN_PATTERN } from '#src/constants/index';
import { SecurityDomainError } from '#src/errors/index';
import {
  DEVICE_ACTIVATION_LIMITS,
  type DeviceFingerprintBinding,
  type QrActivationPayload,
} from './activationTypes.ts';

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/**
 * Generates a cryptographically random URL-safe activation secret using `crypto.randomBytes`.
 */
export function generateActivationSecret(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

/**
 * Performs constant-time string comparison via `crypto.timingSafeEqual` to prevent timing side-channels.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;

  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Hashes an IP address with SHA-256 so raw client IPs are never stored in activation audit logs.
 */
export function hashIpAddress(ip: string): string {
  return crypto.createHash('sha256').update(ip.trim().toLowerCase(), 'utf8').digest('hex');
}

/**
 * Deterministically normalizes a device fingerprint (string or attribute map) and returns its SHA-256 binding.
 */
export function normalizeAndHashFingerprint(
  rawFingerprint: string | Readonly<Record<string, unknown>>,
): DeviceFingerprintBinding {
  if (typeof rawFingerprint === 'string') {
    const normalized = rawFingerprint.trim().replace(WHITESPACE_RUN_PATTERN, ' ').toLowerCase();
    if (!normalized || normalized.length > DEVICE_ACTIVATION_LIMITS.maxFingerprintLength) {
      throw new SecurityDomainError(
        'Invalid Request',
        'INVALID_DEVICE_FINGERPRINT',
        'Device fingerprint must be a non-empty value within allowed bounds.',
        400,
      );
    }

    const fingerprintHash = crypto.createHash('sha256').update(`raw:${normalized}`, 'utf8').digest('hex');
    return { fingerprintHash, algorithm: 'sha256', normalizedKeys: ['raw'] };
  }

  if (!isPlainRecord(rawFingerprint)) {
    throw new SecurityDomainError(
      'Invalid Request',
      'INVALID_DEVICE_FINGERPRINT',
      'Device fingerprint must be a non-empty string or attribute map.',
      400,
    );
  }

  const normalizedEntries: Array<[string, string]> = [];
  for (const key of Object.keys(rawFingerprint).sort()) {
    const value = rawFingerprint[key];
    if (value === undefined || value === null) continue;
    const normKey = key.trim().toLowerCase();
    const normVal = String(value).trim().replace(WHITESPACE_RUN_PATTERN, ' ').toLowerCase();
    if (!normKey || !normVal) continue;
    normalizedEntries.push([normKey, normVal]);
  }

  if (normalizedEntries.length === 0) {
    throw new SecurityDomainError(
      'Invalid Request',
      'INVALID_DEVICE_FINGERPRINT',
      'Device fingerprint map must contain at least one non-empty attribute.',
      400,
    );
  }

  const canonical = JSON.stringify(Object.fromEntries(normalizedEntries));
  if (canonical.length > DEVICE_ACTIVATION_LIMITS.maxFingerprintLength) {
    throw new SecurityDomainError(
      'Invalid Request',
      'INVALID_DEVICE_FINGERPRINT',
      'Device fingerprint exceeds maximum allowed length.',
      400,
    );
  }

  const fingerprintHash = crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
  return {
    fingerprintHash,
    algorithm: 'sha256',
    normalizedKeys: normalizedEntries.map(([k]) => k),
  };
}

/**
 * Produces deterministic canonical JSON for a `QrActivationPayload` with sorted keys.
 */
export function canonicalizeQrPayload(payload: QrActivationPayload): string {
  const ordered: Record<string, unknown> = {
    challengeId: payload.challengeId,
    deviceId: payload.deviceId,
    expiresAtEpochSec: payload.expiresAtEpochSec,
    ...(payload.fingerprintHash !== undefined ? { fingerprintHash: payload.fingerprintHash } : {}),
    issuedAtEpochSec: payload.issuedAtEpochSec,
    nonce: payload.nonce,
    schemaVersion: payload.schemaVersion,
    userCode: payload.userCode,
    verificationUri: payload.verificationUri,
  };

  return JSON.stringify(ordered);
}
