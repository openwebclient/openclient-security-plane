import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLocalKmsCryptoProvider } from '../kmsSigner.ts';
import { signJwt, verifyJwt } from '../tokenUtils.ts';

describe('kmsSigner', () => {
  it('should encrypt and decrypt secrets via AES-256-GCM and reject tampered ciphertexts', async () => {
    const sut = createLocalKmsCryptoProvider();
    const ciphertext = await sut.encryptSecret('partner-refresh-secret-value');

    assert.notEqual(ciphertext, 'partner-refresh-secret-value');
    assert.equal(await sut.decryptSecret(ciphertext), 'partner-refresh-secret-value');

    const tooShort = Buffer.alloc(20).toString('base64url');
    await assert.rejects(() => sut.decryptSecret(tooShort), { message: 'Malformed vault ciphertext.' });

    const raw = Buffer.from(ciphertext, 'base64url');
    const lastByte = raw[raw.length - 1];
    assert.ok(lastByte !== undefined);
    raw[raw.length - 1] = lastByte ^ 0xff;
    await assert.rejects(() => sut.decryptSecret(raw.toString('base64url')));
  });

  it('should publish active + retiring JWKS keys and verify retiring kid tokens', async () => {
    const retiring = createLocalKmsCryptoProvider('alias/openclient-jwt-v1', 'alias/openclient-vault');
    const active = createLocalKmsCryptoProvider('alias/openclient-jwt-v2', 'alias/openclient-vault', {
      retiringProviders: [retiring],
    });

    const oldToken = await signJwt({ sub: 'user-1', iat: 1000, exp: 1600 }, retiring);
    const verified = await verifyJwt(oldToken, active, 1200);
    assert.equal(verified?.header.kid, 'alias/openclient-jwt-v1');

    const jwks = await active.getPublicJwks?.();
    assert.deepEqual(jwks?.map((k) => k.kid), ['alias/openclient-jwt-v2', 'alias/openclient-jwt-v1']);
  });
});
