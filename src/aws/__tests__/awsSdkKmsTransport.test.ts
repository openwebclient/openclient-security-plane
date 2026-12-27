import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLiveAwsKmsTransport } from '../awsSdkKmsTransport.ts';

describe('createLiveAwsKmsTransport', () => {
  it('should bind KMSClient commands and validate Uint8Array response payloads', async () => {
    class MockCmd {
      readonly input: Record<string, unknown>;
      constructor(input: Record<string, unknown> = {}) { this.input = input; }
    }
    class MockKmsClient {
      async send(cmd: unknown): Promise<Record<string, unknown>> {
        if (!(cmd instanceof MockCmd)) throw new Error('unexpected command');
        if ('Plaintext' in cmd.input) return { CiphertextBlob: new Uint8Array([1, 2, 3]) };
        if ('CiphertextBlob' in cmd.input) return { Plaintext: new Uint8Array([4, 5]) };
        if ('Signature' in cmd.input) return { SignatureValid: true };
        if ('Message' in cmd.input) return { Signature: new Uint8Array([9, 8]) };
        return { PublicKey: new Uint8Array([7, 6]) };
      }
    }

    const transport = await createLiveAwsKmsTransport('us-east-1', async () => ({
      KMSClient: MockKmsClient,
      SignCommand: MockCmd,
      VerifyCommand: MockCmd,
      GetPublicKeyCommand: MockCmd,
      EncryptCommand: MockCmd,
      DecryptCommand: MockCmd,
    }));

    assert.deepEqual(await transport.sign({ keyId: 'k', message: Buffer.from('m'), signingAlgorithm: 'ECDSA_SHA_256' }), Buffer.from([9, 8]));
    assert.equal(await transport.verify({ keyId: 'k', message: Buffer.from('m'), signature: Buffer.from([9, 8]), signingAlgorithm: 'ECDSA_SHA_256' }), true);
    assert.deepEqual(await transport.getPublicKey({ keyId: 'k' }), Buffer.from([7, 6]));
    assert.deepEqual(await transport.encrypt({ keyId: 'k', plaintext: Buffer.from('p') }), Buffer.from([1, 2, 3]));
    assert.deepEqual(await transport.decrypt({ keyId: 'k', ciphertextBlob: Buffer.from([1, 2, 3]) }), Buffer.from([4, 5]));
  });

  it('should throw TypeError when KMS SDK exports or response byte fields are malformed', async () => {
    await assert.rejects(() => createLiveAwsKmsTransport('us-east-1', async () => null), TypeError);
    await assert.rejects(() => createLiveAwsKmsTransport('us-east-1', async () => ({})), TypeError);
  });
});
