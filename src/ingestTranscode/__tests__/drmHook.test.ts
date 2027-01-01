import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_CI_DRM_KEY_ID,
  IngestTranscodeError,
  resolveDrmPackagingConfig,
  TRANSCODE_ERROR_CODES,
  TRANSCODE_MODES,
} from '../index.ts';

describe('resolveDrmPackagingConfig', () => {
  it('defaults to clearkey in CI mode and widevine+fairplay in prod mode', () => {
    const ci = resolveDrmPackagingConfig(TRANSCODE_MODES.CI);
    assert.equal(ci.config.enabled, true);
    assert.deepEqual(ci.config.systems, ['clearkey']);
    assert.equal(ci.keyId, DEFAULT_CI_DRM_KEY_ID);

    const prod = resolveDrmPackagingConfig(TRANSCODE_MODES.PROD);
    assert.equal(prod.config.enabled, true);
    assert.deepEqual(prod.config.systems, ['widevine', 'fairplay']);
    assert.equal(prod.config.keyRotationIntervalSeconds, 86_400);
  });

  it('supports unencrypted packaging when encryptionRequired is false', () => {
    const unencrypted = resolveDrmPackagingConfig(TRANSCODE_MODES.PROD, {
      encryptionRequired: false,
    });
    assert.equal(unencrypted.config.enabled, false);
    assert.deepEqual(unencrypted.config.systems, []);
  });

  it('fails closed on invalid CI/prod DRM combinations and secret-like keyId', () => {
    assert.throws(
      () => resolveDrmPackagingConfig(TRANSCODE_MODES.CI, { systems: ['widevine'] }),
      (err: unknown) =>
        err instanceof IngestTranscodeError && err.code === TRANSCODE_ERROR_CODES.DRM_CONFIG_INVALID,
    );

    assert.throws(
      () => resolveDrmPackagingConfig(TRANSCODE_MODES.PROD, { systems: ['clearkey'] }),
      (err: unknown) =>
        err instanceof IngestTranscodeError && err.code === TRANSCODE_ERROR_CODES.DRM_CONFIG_INVALID,
    );

    assert.throws(
      () => resolveDrmPackagingConfig(TRANSCODE_MODES.PROD, { keyRotationIntervalSeconds: 30 }),
      (err: unknown) =>
        err instanceof IngestTranscodeError && err.code === TRANSCODE_ERROR_CODES.DRM_CONFIG_INVALID,
    );

    assert.throws(
      () => resolveDrmPackagingConfig(TRANSCODE_MODES.CI, { keyId: 'my-secret-value' }),
      (err: unknown) =>
        err instanceof IngestTranscodeError && err.code === TRANSCODE_ERROR_CODES.DRM_CONFIG_INVALID,
    );
  });
});
