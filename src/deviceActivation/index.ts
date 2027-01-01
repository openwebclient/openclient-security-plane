export {
  type HardenedDeviceActivationResult,
  type QrVerificationResult,
  type RevokeDeviceActivationInput,
  type RevokeDeviceActivationResult,
  type StartHardenedActivationInput,
  type VerifyQrActivationInput,
} from './activationContracts.ts';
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
  ACTIVATION_AUDIT_ACTIONS,
  DEFAULT_DEVICE_ACTIVATION_POLICY,
  DEVICE_ACTIVATION_LIMITS,
  DEVICE_ACTIVATION_SCHEMA_VERSION,
  isActivationAuditAction,
  type ActivationAuditAction,
  type ActivationAuditEntry,
  type DeviceActivationPolicy,
  type DeviceFingerprintBinding,
  type QrActivationPayload,
  type RateLimitDecision,
  type SignedQrActivationToken,
} from './activationTypes.ts';
export {
  signQrActivationPayload,
  verifyQrActivationPayload,
  type QrSignatureVerification,
} from './qrPayloadSigner.ts';
