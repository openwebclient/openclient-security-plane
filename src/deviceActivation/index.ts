export {
  canonicalizeQrPayload,
  constantTimeEqual,
  generateActivationSecret,
  hashIpAddress,
  normalizeAndHashFingerprint,
} from './activationCrypto.ts';
export { checkAndIncrementRateLimit } from './activationRateLimiter.ts';
export {
  appendActivationAuditEntry,
  consumeQrNonceOnce,
  listActivationAuditEntries,
} from './activationStore.ts';
export {
  DEFAULT_DEVICE_ACTIVATION_POLICY,
  DEVICE_ACTIVATION_LIMITS,
  DEVICE_ACTIVATION_SCHEMA_VERSION,
  type ActivationAuditAction,
  type ActivationAuditEntry,
  type DeviceActivationPolicy,
  type DeviceFingerprintBinding,
  type HardenedDeviceActivationResult,
  type QrActivationPayload,
  type QrVerificationResult,
  type RateLimitDecision,
  type RevokeDeviceActivationInput,
  type RevokeDeviceActivationResult,
  type SignedQrActivationToken,
  type StartHardenedActivationInput,
  type VerifyQrActivationInput,
} from './activationTypes.ts';
export {
  signQrActivationPayload,
  verifyQrActivationPayload,
  type QrSignatureVerification,
} from './qrPayloadSigner.ts';
