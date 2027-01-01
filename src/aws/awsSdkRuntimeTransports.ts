import type { DynamoRecord } from '#src/storage/dynamoClient';
import { isPlainJsonObject } from './apiGatewayParsing.ts';
import type { AwsDynamoTransport } from './awsSdkDynamoStore.ts';
import { createLiveAwsKmsTransport } from './awsSdkKmsTransport.ts';

export { createLiveAwsKmsTransport };

interface DynamoSdkResult {
  readonly Item?: unknown;
  readonly Items?: unknown;
}

type MarshalledAttributeMap = Record<string, unknown>;

type DynamoCommandInput = {
  readonly TableName: string;
  readonly Key?: MarshalledAttributeMap;
  readonly ConsistentRead?: boolean | undefined;
  readonly Item?: MarshalledAttributeMap;
  readonly ConditionExpression?: string | undefined;
  readonly KeyConditionExpression?: string;
  readonly ExpressionAttributeValues?: MarshalledAttributeMap;
};

type DynamoMarshallInput =
  | DynamoRecord
  | { readonly pk: string; readonly sk: string }
  | { readonly ':pk': string; readonly ':sk'?: string };

/** Unvalidated DynamoDB item returned by `unmarshall` prior to `pk`/`sk` verification. */
export interface UnmarshalledDynamoItem {
  readonly pk?: unknown;
  readonly sk?: unknown;
  readonly [attribute: string]: unknown;
}

/** Validated ES module exports object returned by `importValidatedSdkModule`. */
export interface SdkModuleExports {
  readonly [exportName: string]: unknown;
}

interface SdkClientLike {
  send(command: unknown): Promise<DynamoSdkResult>;
}

type SdkCtor = new (input?: DynamoCommandInput) => unknown;
type SdkClientCtor = new (cfg: { readonly region?: string }) => SdkClientLike;
type MarshallFn = (input: DynamoMarshallInput, opts?: { readonly removeUndefinedValues?: boolean }) => MarshalledAttributeMap;
type UnmarshallFn = (input: MarshalledAttributeMap) => UnmarshalledDynamoItem;

const isConstructor = (val: unknown): val is SdkCtor => typeof val === 'function';
const isClientConstructor = (val: unknown): val is SdkClientCtor => typeof val === 'function';

function readExportedCtor(mod: SdkModuleExports, name: string): SdkCtor {
  const val = mod[name];
  if (!isConstructor(val)) throw new TypeError(`AWS SDK module missing constructor "${name}".`);
  return val;
}

function readExportedFn<TFn>(mod: SdkModuleExports, name: string, check: (v: unknown) => v is TFn): TFn {
  const val = mod[name];
  if (!check(val)) throw new TypeError(`AWS SDK module missing function "${name}".`);
  return val;
}

function toDynamoRecord(raw: UnmarshalledDynamoItem): DynamoRecord {
  const { pk, sk } = raw;
  if (typeof pk !== 'string' || typeof sk !== 'string') {
    throw new TypeError('Unmarshalled DynamoDB item is missing string pk/sk keys.');
  }
  return { ...raw, pk, sk };
}

/** Dynamically loads and validates an ES module object at runtime without unsafe type casts. */
export async function importValidatedSdkModule(
  specifier: string,
  importer: (id: string) => Promise<unknown> = (id) => import(id),
): Promise<SdkModuleExports> {
  const mod = await importer(specifier);
  if (!isPlainJsonObject(mod)) throw new TypeError(`Expected module object from "${specifier}".`);
  return mod;
}

/**
 * Creates a live AWS SDK v3 DynamoDB transport backed by the Node Lambda runtime SDK.
 */
export async function createLiveAwsDynamoTransport(
  region?: string,
  importer?: (id: string) => Promise<unknown>,
): Promise<AwsDynamoTransport> {
  const sdk = await importValidatedSdkModule('@aws-sdk/client-dynamodb', importer);
  const utilMod = await importValidatedSdkModule('@aws-sdk/util-dynamodb', importer);

  const DynamoDBClient = readExportedFn(sdk, 'DynamoDBClient', isClientConstructor);
  const GetItemCommand = readExportedCtor(sdk, 'GetItemCommand');
  const PutItemCommand = readExportedCtor(sdk, 'PutItemCommand');
  const QueryCommand = readExportedCtor(sdk, 'QueryCommand');

  const DeleteItemCommand = readExportedCtor(sdk, 'DeleteItemCommand');
  const marshall = readExportedFn(utilMod, 'marshall', (v): v is MarshallFn => typeof v === 'function');
  const unmarshall = readExportedFn(utilMod, 'unmarshall', (v): v is UnmarshallFn => typeof v === 'function');

  const client = new DynamoDBClient(region ? { region } : {});

  const transport: AwsDynamoTransport = {
    async getItem({ tableName, key, consistentRead }) {
      const res = await client.send(
        new GetItemCommand({ TableName: tableName, Key: marshall(key), ConsistentRead: consistentRead }),
      );
      const item = res['Item'];
      return isPlainJsonObject(item) ? toDynamoRecord(unmarshall(item)) : null;
    },
    async putItem({ tableName, item, conditionExpression }) {
      await client.send(
        new PutItemCommand({
          TableName: tableName,
          Item: marshall(item, { removeUndefinedValues: true }),
          ConditionExpression: conditionExpression,
        }),
      );
    },
    async queryByPk({ tableName, pk, skPrefix }) {
      const keyCondition = skPrefix ? 'pk = :pk AND begins_with(sk, :sk)' : 'pk = :pk';
      const values = skPrefix ? { ':pk': pk, ':sk': skPrefix } : { ':pk': pk };
      const res = await client.send(
        new QueryCommand({
          TableName: tableName,
          KeyConditionExpression: keyCondition,
          ExpressionAttributeValues: marshall(values),
        }),
      );
      const rawItems = Array.isArray(res['Items']) ? res['Items'] : [];
      return rawItems.filter(isPlainJsonObject).map((entry) => toDynamoRecord(unmarshall(entry)));
    },
    async deleteItem({ tableName, key }) {
      await client.send(new DeleteItemCommand({ TableName: tableName, Key: marshall(key) }));
    },
  };

  return Object.freeze(transport);
}
