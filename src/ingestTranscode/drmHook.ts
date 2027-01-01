import { DRM_SYSTEMS, type DrmPackagingConfig, type DrmSystem } from '#contracts/index';
import { DEFAULT_CI_DRM_KEY_ID, INGEST_TRANSCODE_LIMITS } from './constants.ts';
import {
  TRANSCODE_ERROR_CODES,
  TRANSCODE_MODES,
  type TranscodeDrmRequest,
  type TranscodeMode,
} from './contracts.ts';
import { isDrmSystem } from './guards.ts';
import { IngestTranscodeError } from './IngestTranscodeError.ts';

const PROD_DEFAULT_SYSTEMS: readonly DrmSystem[] = Object.freeze([
  DRM_SYSTEMS.WIDEVINE,
  DRM_SYSTEMS.FAIRPLAY,
]);
const CI_DEFAULT_SYSTEMS: readonly DrmSystem[] = Object.freeze([DRM_SYSTEMS.CLEARKEY]);

function validateKeyId(keyId?: string): void {
  if (keyId === undefined) return;
  const trimmed = keyId.trim();
  if (trimmed.length === 0 || /secret|password|private/i.test(trimmed)) {
    throw new IngestTranscodeError({
      code: TRANSCODE_ERROR_CODES.DRM_CONFIG_INVALID,
      stage: 'package',
      message: 'DRM keyId must be a non-empty public key identifier, never a raw secret.',
    });
  }
}

/**
 * Resolves and validates DRM packaging configuration for CI (ClearKey) or prod (Widevine/FairPlay).
 * Fails closed when encryption is required without valid DRM systems.
 */
export function resolveDrmPackagingConfig(
  mode: TranscodeMode = TRANSCODE_MODES.CI,
  request?: TranscodeDrmRequest,
): { readonly config: DrmPackagingConfig; readonly keyId: string } {
  const effectiveMode = request?.mode ?? mode;
  const encryptionRequired = request?.encryptionRequired ?? true;
  validateKeyId(request?.keyId);

  if (!encryptionRequired) {
    return {
      config: { enabled: false, systems: Object.freeze([]) },
      keyId: request?.keyId ?? DEFAULT_CI_DRM_KEY_ID,
    };
  }

  const requestedSystems = request?.systems;
  if (requestedSystems !== undefined) {
    if (requestedSystems.length === 0 || requestedSystems.some((sys) => !isDrmSystem(sys))) {
      throw new IngestTranscodeError({
        code: TRANSCODE_ERROR_CODES.DRM_CONFIG_INVALID,
        stage: 'package',
        message: 'DRM systems must be a non-empty list of supported DRM schemes.',
      });
    }
  }

  if (effectiveMode === TRANSCODE_MODES.CI) {
    const systems = requestedSystems ?? CI_DEFAULT_SYSTEMS;
    if (systems.some((sys) => sys !== DRM_SYSTEMS.CLEARKEY)) {
      throw new IngestTranscodeError({
        code: TRANSCODE_ERROR_CODES.DRM_CONFIG_INVALID,
        stage: 'package',
        message: 'CI mode only permits clearkey DRM packaging.',
      });
    }

    return {
      config: { enabled: true, systems },
      keyId: request?.keyId ?? DEFAULT_CI_DRM_KEY_ID,
    };
  }

  const prodSystems = requestedSystems ?? PROD_DEFAULT_SYSTEMS;
  if (prodSystems.includes(DRM_SYSTEMS.CLEARKEY)) {
    throw new IngestTranscodeError({
      code: TRANSCODE_ERROR_CODES.DRM_CONFIG_INVALID,
      stage: 'package',
      message: 'Production mode forbids clearkey DRM; use widevine, fairplay, or playready.',
    });
  }

  const keyRotationIntervalSeconds =
    request?.keyRotationIntervalSeconds ?? INGEST_TRANSCODE_LIMITS.defaultKeyRotationIntervalSeconds;
  if (keyRotationIntervalSeconds < 60) {
    throw new IngestTranscodeError({
      code: TRANSCODE_ERROR_CODES.DRM_CONFIG_INVALID,
      stage: 'package',
      message: 'DRM keyRotationIntervalSeconds must be at least 60 seconds.',
    });
  }

  return {
    config: {
      enabled: true,
      systems: prodSystems,
      keyRotationIntervalSeconds,
    },
    keyId: request?.keyId ?? 'prod-kms-managed-kid',
  };
}
