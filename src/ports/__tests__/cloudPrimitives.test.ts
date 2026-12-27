import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CLOUD_CONTROL_PLANE_MAP, resolveCloudSecurityDefaults } from '../cloudPrimitives.ts';

describe('Cloud-Agnostic Control-Plane Ports (RFC-003 §2.7)', () => {
  it('should resolve free-tier dev defaults vs production retention across providers', () => {
    const dev = resolveCloudSecurityDefaults({ stage: 'dev', provider: 'cloudflare' });
    assert.equal(dev.isProduction, false);
    assert.equal(dev.provider, 'cloudflare');
    assert.equal(dev.logRetentionDays, 7);
    assert.equal(dev.keyDeletionWindowDays, 7);
    assert.equal(dev.dlqRetentionDays, 4);
    assert.equal(dev.maxConcurrency, 25);
    assert.equal(dev.retainStatefulData, false);

    const prod = resolveCloudSecurityDefaults({ stage: 'prod', provider: 'gcp', maxConcurrency: 50 });
    assert.equal(prod.isProduction, true);
    assert.equal(prod.provider, 'gcp');
    assert.equal(prod.logRetentionDays, 30);
    assert.equal(prod.keyDeletionWindowDays, 30);
    assert.equal(prod.dlqRetentionDays, 14);
    assert.equal(prod.maxConcurrency, 50);
    assert.equal(prod.retainStatefulData, true);
  });

  it('should publish complete primitive bindings for every supported cloud provider', () => {
    for (const provider of ['aws', 'gcp', 'heroku', 'cloudflare', 'self-hosted', 'local'] as const) {
      const bindings = CLOUD_CONTROL_PLANE_MAP[provider];
      assert.ok(bindings.kvStore.length > 0);
      assert.ok(bindings.signer.length > 0);
      assert.ok(bindings.vaultCipher.length > 0);
      assert.ok(bindings.pubSubAndDlq.length > 0);
      assert.ok(bindings.computeEdge.length > 0);
    }
  });
});
