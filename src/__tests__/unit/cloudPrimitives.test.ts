import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CloudRuntimeProvider } from '../../../dist/src/ports/index.js';
import {
  CLOUD_CONTROL_PLANE_MAP,
  resolveCloudSecurityDefaults,
} from '../../../dist/src/ports/index.js';

describe('Cloud-Agnostic Control-Plane Ports (RFC-003 §2.7)', () => {
  it('should resolve free-tier dev defaults vs production retention across providers', () => {
    const dev = resolveCloudSecurityDefaults({ stage: 'dev', provider: 'gcp' });
    assert.equal(dev.provider, 'gcp');
    assert.equal(dev.isProduction, false);
    assert.equal(dev.logRetentionDays, 7);
    assert.equal(dev.keyDeletionWindowDays, 7);
    assert.equal(dev.dlqRetentionDays, 4);
    assert.equal(dev.maxConcurrency, 25);
    assert.equal(dev.retainStatefulData, false);

    const prod = resolveCloudSecurityDefaults({ stage: 'prod', provider: 'heroku', maxConcurrency: 50 });
    assert.equal(prod.isProduction, true);
    assert.equal(prod.logRetentionDays, 30);
    assert.equal(prod.keyDeletionWindowDays, 30);
    assert.equal(prod.dlqRetentionDays, 14);
    assert.equal(prod.maxConcurrency, 50);
    assert.equal(prod.retainStatefulData, true);
  });

  it('should publish complete primitive bindings for every supported cloud provider', () => {
    const providers: ReadonlyArray<CloudRuntimeProvider> = ['aws', 'gcp', 'heroku', 'cloudflare', 'self-hosted', 'local'];
    for (const provider of providers) {
      const binding = CLOUD_CONTROL_PLANE_MAP[provider];
      assert.ok(binding.kvStore);
      assert.ok(binding.signer);
      assert.ok(binding.vaultCipher);
      assert.ok(binding.pubSubAndDlq);
      assert.ok(binding.computeEdge);
    }
  });
});
