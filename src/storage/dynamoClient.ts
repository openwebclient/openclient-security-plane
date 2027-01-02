import { MS_PER_SECOND } from '#src/constants/time';
import {
  ConditionalWriteConflictError,
  type DocumentAndTtlKvStorePort,
  type KeyValueRecord,
} from '#src/ports/storagePort';

/**
 * Single-table DynamoDB record keyed by partition (`pk`) and composite sort key (`sk`).
 */
export interface DynamoRecord extends KeyValueRecord {
  pk: string;
  sk: string;
  /** Optional DynamoDB TTL epoch timestamp in seconds for automatic expiry & stream fan-out. */
  ttl?: number;
  [key: string]: unknown;
}

/**
 * Error thrown when a DynamoDB `attribute_not_exists` or optimistic lock condition fails.
 */
export class DynamoConditionalCheckError extends ConditionalWriteConflictError {
  constructor(message = 'DynamoDB conditional check failed.') {
    super(message);
    this.name = 'DynamoConditionalCheckError';
  }
}

/**
 * Narrow DynamoDB single-table persistence boundary supporting `LeadingKeys` partitions,
 * conditional writes, and TTL-aware queries.
 */
export interface DynamoDocumentStore extends DocumentAndTtlKvStorePort {
  getItem(pk: string, sk: string, consistentRead?: boolean): Promise<DynamoRecord | null>;
  putItem(record: DynamoRecord, options?: { ifNotExists?: boolean }): Promise<void>;
  queryByPk(pk: string, skPrefix?: string): Promise<DynamoRecord[]>;
  deleteItem(pk: string, sk: string): Promise<void>;
  drainExpiredByPrefix(pkPrefix: string, nowEpochSec: number): Promise<DynamoRecord[]>;
}

/**
 * Creates a zero-dependency in-memory DynamoDB single-table emulator honoring
 * composite keys, conditional puts, and TTL expiration filtering.
 */
export function createInMemoryDynamoStore(nowEpochSec: () => number = () => Math.floor(Date.now() / MS_PER_SECOND)): DynamoDocumentStore {
  const table = new Map<string, DynamoRecord>();

  const toKey = (pk: string, sk: string): string => `${pk}\u0000${sk}`;

  const isExpired = (record: DynamoRecord): boolean =>
    typeof record.ttl === 'number' && record.ttl <= nowEpochSec();

  async function getItem(pk: string, sk: string): Promise<DynamoRecord | null> {
    const found = table.get(toKey(pk, sk));
    if (!found || isExpired(found)) return null;

    return { ...found };
  }

  async function putItem(record: DynamoRecord, options?: { ifNotExists?: boolean }): Promise<void> {
    const key = toKey(record.pk, record.sk);
    const existing = table.get(key);

    if (options?.ifNotExists && existing && !isExpired(existing)) {
      throw new DynamoConditionalCheckError(`Item already exists for ${record.pk}/${record.sk}.`);
    }

    table.set(key, { ...record });
  }

  async function queryByPk(pk: string, skPrefix = ''): Promise<DynamoRecord[]> {
    const results: DynamoRecord[] = [];

    for (const record of table.values()) {
      if (record.pk !== pk || isExpired(record)) continue;
      if (skPrefix && !record.sk.startsWith(skPrefix)) continue;

      results.push({ ...record });
    }

    return results.sort((a, b) => a.sk.localeCompare(b.sk));
  }

  async function deleteItem(pk: string, sk: string): Promise<void> {
    table.delete(toKey(pk, sk));
  }

  async function drainExpiredByPrefix(pkPrefix: string, currentSec: number): Promise<DynamoRecord[]> {
    const expired: DynamoRecord[] = [];

    for (const [key, record] of table.entries()) {
      if (!record.pk.startsWith(pkPrefix)) continue;
      if (typeof record.ttl !== 'number' || record.ttl > currentSec) continue;

      expired.push({ ...record });
      table.delete(key);
    }

    return expired;
  }

  return Object.freeze({
    getItem,
    putItem,
    queryByPk,
    deleteItem,
    drainExpiredByPrefix,
  });
}
