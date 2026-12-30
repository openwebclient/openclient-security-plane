import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/securityFixtures';
import { createLocalKmsCryptoProvider } from '#src/crypto/kmsSigner';
import {
  canonicalizeConfigJson,
  signConfigBundle,
  verifySignedConfigBundle,
} from '../featureFlagSigner.ts';

describe('featureFlagSigner', () => {
  it('canonicalizes JSON deterministically regardless of key insertion order', () => {
    const a = canonicalizeConfigJson({ z: 1, a: { d: 2, b: 3 } });
    const b = canonicalizeConfigJson({ a: { b: 3, d: 2 }, z: 1 });
    assert.equal(a, b);
  });

  it('signs a config bundle with KMS and detects tampering or expiration', async () => {
    const config = mockSecurityPlaneConfig();
    const crypto = createLocalKmsCryptoProvider(config.signingKeyId, config.vaultKeyId);
    const now = 1_700_000_000;

    const bundle = await signConfigBundle({
      config,
      crypto,
      releaseChannel: 'stable',
      flags: {
        'playback.adaptive_abr': {
          flagKey: 'playback.adaptive_abr',
          value: true,
          valueType: 'boolean',
          reason: 'DEFAULT_VALUE',
          version: 1,
        },
      },
      configs: {},
      nowEpochSec: now,
      ttlSec: 300,
    });

    const ok = await verifySignedConfigBundle(bundle, crypto, config, now + 60);
    assert.equal(ok.valid, true);
    assert.equal(ok.keyId, config.signingKeyId);

    const tampered = {
      ...bundle,
      flags: {
        'playback.adaptive_abr': {
          flagKey: 'playback.adaptive_abr',
          value: false,
          valueType: 'boolean' as const,
          reason: 'DEFAULT_VALUE' as const,
          version: 1,
        },
      },
    };
    const tamperedRes = await verifySignedConfigBundle(tampered, crypto, config, now + 60);
    assert.equal(tamperedRes.valid, false);
    assert.equal(tamperedRes.reason, 'DIGEST_MISMATCH');

    const expiredRes = await verifySignedConfigBundle(bundle, crypto, config, now + 400);
    assert.equal(expiredRes.valid, false);
  });
});
