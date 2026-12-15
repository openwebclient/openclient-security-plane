import type { DynamoRecord } from '../storage/dynamoClient.ts';
import type { AwsDynamoTransport } from './awsSdkDynamoStore.ts';
import type { AwsKmsTransport } from './awsSdkKmsProvider.ts';

interface SdkClientLike {
  send(command: unknown): Promise<Record<string, unknown>>;
}

type SdkCtor = new (input?: Record<string, unknown>) => unknown;

interface DynamoSdkModule {
  DynamoDBClient: new (cfg: Record<string, unknown>) => SdkClientLike;
  GetItemCommand: SdkCtor;
  PutItemCommand: SdkCtor;
  QueryCommand: SdkCtor;
  DeleteItemCommand: SdkCtor;
}

interface DynamoUtilModule {
  marshall(input: Record<string, unknown>, opts?: { removeUndefinedValues?: boolean }): Record<string, unknown>;
  unmarshall(input: Record<string, unknown>): Record<string, unknown>;
}

interface KmsSdkModule {
  KMSClient: new (cfg: Record<string, unknown>) => SdkClientLike;
  SignCommand: SdkCtor;
  VerifyCommand: SdkCtor;
  GetPublicKeyCommand: SdkCtor;
  EncryptCommand: SdkCtor;
  DecryptCommand: SdkCtor;
}

async function importRuntimeModule<T>(specifier: string): Promise<T> {
  return (await import(specifier)) as T;
}

/**
 * Creates a live AWS SDK v3 DynamoDB transport backed by the Node 22 Lambda runtime SDK.
 */
export async function createLiveAwsDynamoTransport(region?: string): Promise<AwsDynamoTransport> {
  const sdk = await importRuntimeModule<DynamoSdkModule>('@aws-sdk/client-dynamodb');
  const util = await importRuntimeModule<DynamoUtilModule>('@aws-sdk/util-dynamodb');
  const client = new sdk.DynamoDBClient(region ? { region } : {});

  const transport: AwsDynamoTransport = {
    async getItem({ tableName, key, consistentRead }) {
      const res = await client.send(
        new sdk.GetItemCommand({
          TableName: tableName,
          Key: util.marshall(key),
          ConsistentRead: consistentRead,
        }),
      );

      return res.Item ? (util.unmarshall(res.Item as Record<string, unknown>) as DynamoRecord) : null;
    },

    async putItem({ tableName, item, conditionExpression }) {
      await client.send(
        new sdk.PutItemCommand({
          TableName: tableName,
          Item: util.marshall(item, { removeUndefinedValues: true }),
          ConditionExpression: conditionExpression,
        }),
      );
    },

    async queryByPk({ tableName, pk, skPrefix }) {
      const keyCondition = skPrefix ? 'pk = :pk AND begins_with(sk, :sk)' : 'pk = :pk';
      const values = skPrefix ? { ':pk': pk, ':sk': skPrefix } : { ':pk': pk };
      const res = await client.send(
        new sdk.QueryCommand({
          TableName: tableName,
          KeyConditionExpression: keyCondition,
          ExpressionAttributeValues: util.marshall(values),
        }),
      );

      const items = (res.Items as Array<Record<string, unknown>> | undefined) ?? [];

      return items.map((entry) => util.unmarshall(entry) as DynamoRecord);
    },

    async deleteItem({ tableName, key }) {
      await client.send(new sdk.DeleteItemCommand({ TableName: tableName, Key: util.marshall(key) }));
    },
  };

  return Object.freeze(transport);
}

/**
 * Creates a live AWS SDK v3 KMS transport backed by the Node 22 Lambda runtime SDK.
 */
export async function createLiveAwsKmsTransport(region?: string): Promise<AwsKmsTransport> {
  const sdk = await importRuntimeModule<KmsSdkModule>('@aws-sdk/client-kms');
  const client = new sdk.KMSClient(region ? { region } : {});

  const transport: AwsKmsTransport = {
    async sign({ keyId, message, signingAlgorithm }) {
      const res = await client.send(
        new sdk.SignCommand({
          KeyId: keyId,
          Message: message,
          MessageType: 'RAW',
          SigningAlgorithm: signingAlgorithm,
        }),
      );

      return Buffer.from(res.Signature as Uint8Array);
    },

    async verify({ keyId, message, signature, signingAlgorithm }) {
      const res = await client.send(
        new sdk.VerifyCommand({
          KeyId: keyId,
          Message: message,
          MessageType: 'RAW',
          Signature: signature,
          SigningAlgorithm: signingAlgorithm,
        }),
      );

      return Boolean(res.SignatureValid);
    },

    async getPublicKey({ keyId }) {
      const res = await client.send(new sdk.GetPublicKeyCommand({ KeyId: keyId }));

      return Buffer.from(res.PublicKey as Uint8Array);
    },

    async encrypt({ keyId, plaintext }) {
      const res = await client.send(new sdk.EncryptCommand({ KeyId: keyId, Plaintext: plaintext }));

      return Buffer.from(res.CiphertextBlob as Uint8Array);
    },

    async decrypt({ keyId, ciphertextBlob }) {
      const res = await client.send(
        new sdk.DecryptCommand({ KeyId: keyId, CiphertextBlob: ciphertextBlob }),
      );

      return Buffer.from(res.Plaintext as Uint8Array);
    },
  };

  return Object.freeze(transport);
}
