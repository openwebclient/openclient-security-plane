import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createManagedSecretVault } from '../secretVaultPort.ts';

describe('secretVaultPort', () => {
  it('should enforce TTL caching and recursive secret redaction in createManagedSecretVault', async () => {
    let now = 1_000;
    let calls = 0;
    const vault = createManagedSecretVault({
      ttlMs: 5_000,
      nowMs: () => now,
      loader: async (key) => {
        calls += 1;
        return key === 'PARTNER_SECRET' ? 'super-secret-value-999' : null;
      },
    });

    assert.equal(await vault.getSecret('  '), null);
    assert.equal(await vault.getSecret('PARTNER_SECRET'), 'super-secret-value-999');
    assert.equal(await vault.getSecret('PARTNER_SECRET'), 'super-secret-value-999');
    assert.equal(calls, 1);

    now = 7_000;
    assert.equal(await vault.getSecret('PARTNER_SECRET'), 'super-secret-value-999');
    assert.equal(calls, 2);

    vault.invalidateSecret('PARTNER_SECRET');
    assert.equal(await vault.getSecret('PARTNER_SECRET'), 'super-secret-value-999');
    assert.equal(calls, 3);

    vault.invalidateSecret();
    const redacted = vault.redactForAudit({
      authorization: 'Bearer abc',
      nested: { note: 'leaked super-secret-value-999 in log', token: 'raw-tok', safe: 'ok' },
    });
    assert.equal(redacted['authorization'], '[REDACTED]');
    const nested = redacted['nested'];
    assert.ok(typeof nested === 'object' && nested !== null && !Array.isArray(nested));
    const nestedRec: Record<string, unknown> = { ...nested };
    assert.equal(nestedRec['token'], '[REDACTED]');
    assert.equal(nestedRec['note'], 'leaked [REDACTED] in log');
    assert.equal(nestedRec['safe'], 'ok');
  });
});
