import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { createAwsSdkKmsProvider, type AwsKmsTransport } from '../awsSdkKmsProvider.ts';

describe('createAwsSdkKmsProvider', () => {
  it('should throw TypeError when signingKeyId or vaultKeyId is blank', () => {
    const noopTransport: AwsKmsTransport = {
      async sign() { return Buffer.alloc(0); },
      async verify() { return false; },
      async getPublicKey() { return Buffer.alloc(0); },
      async encrypt() { return Buffer.alloc(0); },
      async decrypt() { return Buffer.alloc(0); },
    };

    assert.throws(
      () => createAwsSdkKmsProvider({ signingKeyId: '', vaultKeyId: 'v1', transport: noopTransport }),
      TypeError,
    );
  });

  it('should isolate signing vs vault key IDs, normalize ES256 signatures, and cache getPublicJwk', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const usedKeys: Array<readonly [string, string]> = [];
    let getPublicKeyCalls = 0;

    const transport: AwsKmsTransport = {
      async sign({ keyId, message }) {
        usedKeys.push(['sign', keyId]);
        return crypto.sign('sha256', message, { key: privateKey, dsaEncoding: 'der' });
      },
      async verify({ keyId, message, signature }) {
        usedKeys.push(['verify', keyId]);
        return crypto.verify('sha256', message, { key: publicKey, dsaEncoding: 'der' }, signature);
      },
      async getPublicKey({ keyId }) {
        getPublicKeyCalls += 1;
        usedKeys.push(['getPublicKey', keyId]);
        return Buffer.from(publicKey.export({ format: 'der', type: 'spki' }));
      },
      async encrypt({ keyId, plaintext }) {
        usedKeys.push(['encrypt', keyId]);
        return Buffer.from(`enc:${plaintext.toString('utf8')}`, 'utf8');
      },
      async decrypt({ keyId, ciphertextBlob }) {
        usedKeys.push(['decrypt', keyId]);
        return Buffer.from(ciphertextBlob.toString('utf8').replace(/^enc:/, ''), 'utf8');
      },
    };

    const sut = createAwsSdkKmsProvider({
      signingKeyId: 'arn:aws:kms:us-east-1:111:key/signing',
      vaultKeyId: 'arn:aws:kms:us-east-1:111:key/vault',
      transport,
    });

    const msg = Buffer.from('jwt-payload', 'utf8');
    const sig = await sut.signBytes(msg);
    assert.equal(sig.length, 64);
    assert.equal(await sut.verifyBytes(msg, sig), true);

    const jwk1 = await sut.getPublicJwk();
    const jwk2 = await sut.getPublicJwk();
    assert.equal(getPublicKeyCalls, 1);
    assert.deepEqual(jwk1, jwk2);

    const encrypted = await sut.encryptSecret('partner-refresh-secret');
    assert.equal(await sut.decryptSecret(encrypted), 'partner-refresh-secret');
    assert.ok(usedKeys.some(([op, id]) => op === 'sign' && id.endsWith('/signing')));
    assert.ok(usedKeys.some(([op, id]) => op === 'encrypt' && id.endsWith('/vault')));

    await assert.rejects(() => sut.decryptSecret(''), /Malformed vault ciphertext/);
  });
});
