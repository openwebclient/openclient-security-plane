import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLocalKmsCryptoProvider } from '#src/crypto/kmsSigner';
import type { CryptographicKmsPort } from '../kmsPort.ts';

describe('kmsPort', () => {
  it('should enforce CryptographicKmsPort asymmetric signing and symmetric cipher contracts', async () => {
    const kms: CryptographicKmsPort = createLocalKmsCryptoProvider('kid-1', 'vault-1');
    const sig = await kms.signBytes(Buffer.from('payload'));

    assert.equal(await kms.verifyBytes(Buffer.from('payload'), sig, 'kid-1'), true);
    const jwk = await kms.getPublicJwk();
    assert.equal(jwk.kid, 'kid-1');

    const cipher = await kms.encryptSecret('partner-token-xyz');
    assert.equal(await kms.decryptSecret(cipher), 'partner-token-xyz');
  });
});
