/** Provider-neutral partitioned key-value/document record with optional native TTL (RFC-003 §2.7). */
export interface KeyValueRecord {
  pk: string;
  sk: string;
  /** Optional database-native TTL epoch timestamp in seconds for automatic expiry. */
  ttl?: number;
  [key: string]: unknown;
}

/** Provider-neutral optimistic concurrency / conditional-write violation error (`409 Conflict`). */
export class ConditionalWriteConflictError extends Error {
  constructor(message = 'Conditional write check failed.') {
    super(message);
    this.name = 'ConditionalWriteConflictError';
  }
}

/** Provider-agnostic TTL Document & Key-Value persistence contract (RFC-003 §2.7). */
export interface DocumentAndTtlKvStorePort {
  getItem<T extends KeyValueRecord>(pk: string, sk: string, consistentRead?: boolean): Promise<T | null>;
  putItem(record: KeyValueRecord, options?: { ifNotExists?: boolean }): Promise<void>;
  queryByPk<T extends KeyValueRecord>(pk: string, skPrefix?: string): Promise<T[]>;
  deleteItem(pk: string, sk: string): Promise<void>;
  drainExpiredByPrefix(pkPrefix: string, nowEpochSec: number): Promise<KeyValueRecord[]>;
}
