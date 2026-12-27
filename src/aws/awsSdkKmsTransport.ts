import { isPlainJsonObject } from './apiGatewayParsing.ts';
import type { AwsKmsTransport } from './awsSdkKmsProvider.ts';

interface SdkClientLike {
  send(command: unknown): Promise<Record<string, unknown>>;
}

type SdkCtor = new (input?: Record<string, unknown>) => unknown;
type SdkClientCtor = new (cfg: Record<string, unknown>) => SdkClientLike;

function isSdkCtor(val: unknown): val is SdkCtor {
  return typeof val === 'function';
}

function isSdkClientCtor(val: unknown): val is SdkClientCtor {
  return typeof val === 'function';
}

function readCtor(mod: Record<string, unknown>, name: string): SdkCtor {
  const val = mod[name];
  if (!isSdkCtor(val)) throw new TypeError(`KMS SDK module missing constructor "${name}".`);

  return val;
}

function readClientCtor(mod: Record<string, unknown>, name: string): SdkClientCtor {
  const val = mod[name];
  if (!isSdkClientCtor(val)) throw new TypeError(`KMS SDK module missing client "${name}".`);

  return val;
}

function readByteField(res: Record<string, unknown>, field: string): Buffer {
  const val = res[field];
  if (!(val instanceof Uint8Array)) {
    throw new TypeError(`AWS KMS response missing Uint8Array field "${field}".`);
  }

  return Buffer.from(val);
}

/**
 * Creates a live AWS SDK v3 KMS transport backed by the Node Lambda runtime SDK.
 */
export async function createLiveAwsKmsTransport(
  region?: string,
  importer: (id: string) => Promise<unknown> = (id) => import(id),
): Promise<AwsKmsTransport> {
  const mod = await importer('@aws-sdk/client-kms');
  if (!isPlainJsonObject(mod)) throw new TypeError('Expected module object from "@aws-sdk/client-kms".');

  const KMSClient = readClientCtor(mod, 'KMSClient');
  const SignCommand = readCtor(mod, 'SignCommand');
  const VerifyCommand = readCtor(mod, 'VerifyCommand');
  const GetPublicKeyCommand = readCtor(mod, 'GetPublicKeyCommand');
  const EncryptCommand = readCtor(mod, 'EncryptCommand');
  const DecryptCommand = readCtor(mod, 'DecryptCommand');

  const client = new KMSClient(region ? { region } : {});

  const transport: AwsKmsTransport = {
    async sign({ keyId, message, signingAlgorithm }) {
      const res = await client.send(
        new SignCommand({ KeyId: keyId, Message: message, MessageType: 'RAW', SigningAlgorithm: signingAlgorithm }),
      );

      return readByteField(res, 'Signature');
    },

    async verify({ keyId, message, signature, signingAlgorithm }) {
      const res = await client.send(
        new VerifyCommand({
          KeyId: keyId,
          Message: message,
          MessageType: 'RAW',
          Signature: signature,
          SigningAlgorithm: signingAlgorithm,
        }),
      );

      return Boolean(res['SignatureValid']);
    },

    async getPublicKey({ keyId }) {
      const res = await client.send(new GetPublicKeyCommand({ KeyId: keyId }));

      return readByteField(res, 'PublicKey');
    },

    async encrypt({ keyId, plaintext }) {
      const res = await client.send(new EncryptCommand({ KeyId: keyId, Plaintext: plaintext }));

      return readByteField(res, 'CiphertextBlob');
    },

    async decrypt({ keyId, ciphertextBlob }) {
      const res = await client.send(new DecryptCommand({ KeyId: keyId, CiphertextBlob: ciphertextBlob }));

      return readByteField(res, 'Plaintext');
    },
  };

  return Object.freeze(transport);
}
