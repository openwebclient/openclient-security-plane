import { MS_PER_SECOND } from '#src/constants/time';
import {
  DynamoConditionalCheckError,
  type DynamoDocumentStore,
  type DynamoRecord,
} from '#src/storage/dynamoClient';

/**
 * Structural AWS DynamoDB transport decoupled from concrete SDK package imports so
 * unit tests run offline while Lambda injects `@aws-sdk/client-dynamodb` at runtime.
 */
export interface AwsDynamoTransport {
  getItem(params: {
    tableName: string;
    key: { pk: string; sk: string };
    consistentRead?: boolean;
  }): Promise<DynamoRecord | null>;
  putItem(params: {
    tableName: string;
    item: DynamoRecord;
    conditionExpression?: string;
  }): Promise<void>;
  queryByPk(params: {
    tableName: string;
    pk: string;
    skPrefix?: string;
  }): Promise<DynamoRecord[]>;
  deleteItem(params: { tableName: string; key: { pk: string; sk: string } }): Promise<void>;
}

/**
 * Configuration required to bind `createAwsSdkDynamoStore` to a single DynamoDB table.
 */
export interface AwsSdkDynamoStoreOptions {
  tableName: string;
  transport: AwsDynamoTransport;
  nowEpochSec?: () => number;
}

function isConditionalFailure(err: unknown): boolean {
  if (!(err instanceof Error)) return false;

  return err.name === 'ConditionalCheckFailedException';
}

/**
 * Implements `DynamoDocumentStore` over AWS DynamoDB while preserving TTL filtering,
 * composite `pk`/`sk` keys, and conditional `attribute_not_exists` semantics.
 */
export function createAwsSdkDynamoStore(options: AwsSdkDynamoStoreOptions): DynamoDocumentStore {
  if (!options.tableName.trim()) {
    throw new TypeError('createAwsSdkDynamoStore: tableName is required.');
  }

  const { tableName, transport } = options;
  const nowEpochSec = options.nowEpochSec ?? (() => Math.floor(Date.now() / MS_PER_SECOND));

  const isExpired = (record: DynamoRecord): boolean =>
    typeof record.ttl === 'number' && record.ttl <= nowEpochSec();

  async function getItem(
    pk: string,
    sk: string,
    consistentRead = false,
  ): Promise<DynamoRecord | null> {
    const found = await transport.getItem({ tableName, key: { pk, sk }, consistentRead });
    if (!found || isExpired(found)) return null;

    return found;
  }

  async function putItem(record: DynamoRecord, opts?: { ifNotExists?: boolean }): Promise<void> {
    const conditionExpression = opts?.ifNotExists
      ? 'attribute_not_exists(pk) AND attribute_not_exists(sk)'
      : undefined;

    try {
      await transport.putItem({
        tableName,
        item: record,
        ...(conditionExpression !== undefined ? { conditionExpression } : {}),
      });
    } catch (err: unknown) {
      if (isConditionalFailure(err)) {
        throw new DynamoConditionalCheckError(`Item already exists for ${record.pk}/${record.sk}.`);
      }

      throw err;
    }
  }

  async function queryByPk(pk: string, skPrefix = ''): Promise<DynamoRecord[]> {
    const items = await transport.queryByPk({
      tableName,
      pk,
      ...(skPrefix ? { skPrefix } : {}),
    });

    return items.filter((item) => !isExpired(item));
  }

  async function deleteItem(pk: string, sk: string): Promise<void> {
    await transport.deleteItem({ tableName, key: { pk, sk } });
  }

  async function drainExpiredByPrefix(): Promise<DynamoRecord[]> {
    return [];
  }

  return Object.freeze({
    getItem,
    putItem,
    queryByPk,
    deleteItem,
    drainExpiredByPrefix,
  });
}
