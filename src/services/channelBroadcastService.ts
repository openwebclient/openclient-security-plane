import crypto from 'node:crypto';
import type { DynamoDocumentStore, DynamoRecord } from '../storage/dynamoClient.ts';
import { ChecksumConflictError } from './checksumConflictError.ts';

export { ChecksumConflictError };

/** Subscriber connection row stored inside the DynamoDB `CHANNEL#<channelId>` partition. */
export interface ChannelSubscriber {
  readonly channelId: string;
  readonly connectionId: string;
  readonly endpoint: string;
}

/** Result returned after a self-pruning channel fan-out broadcast (RFC-003 v1.2 §2.5). */
export interface ChannelBroadcastReport {
  readonly channelId: string;
  readonly delivered: number;
  readonly prunedConnections: readonly string[];
  readonly failedConnections: readonly string[];
}

/** Versioned document state stored with a deterministic SHA-256 checksum for optimistic concurrency. */
export interface ChecksummedChannelState {
  readonly channelId: string;
  readonly checksum: string;
  readonly revision: number;
  readonly state: Record<string, unknown>;
}

interface SubscriberRecord extends DynamoRecord {
  connectionId: string;
  endpoint: string;
}

interface StateRecord extends DynamoRecord {
  checksum: string;
  revision: number;
  state: Record<string, unknown>;
}

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  if (!value || typeof value !== 'object') return value;

  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    sorted[key] = canonicalizeValue((value as Record<string, unknown>)[key]);
  }

  return sorted;
}

/** Computes a deterministic SHA-256 hex digest over a canonicalized JSON payload. */
export function computeCanonicalChecksum(value: unknown): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalizeValue(value)), 'utf8')
    .digest('hex');
}

function isGoneError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { statusCode?: number; code?: string | number }).statusCode
    ?? (err as { code?: string | number }).code;

  return code === 410 || code === 'GoneException';
}

/**
 * Serverless channel subscription, self-pruning (`410 Gone`) fan-out broadcast, and
 * checksum-guarded optimistic state sync service backed by DynamoDB `CHANNEL#*` partitions.
 */
export class ChannelBroadcastService {
  private readonly store: DynamoDocumentStore;

  constructor(store: DynamoDocumentStore) {
    this.store = store;
  }

  async subscribe(channelId: string, connectionId: string, endpoint: string): Promise<ChannelSubscriber> {
    if (!channelId.trim() || !connectionId.trim()) {
      throw new TypeError('subscribe: channelId and connectionId are required.');
    }

    await this.store.putItem({
      pk: `CHANNEL#${channelId}`,
      sk: `SUB#${connectionId}`,
      connectionId,
      endpoint,
    });

    return { channelId, connectionId, endpoint };
  }

  async unsubscribe(channelId: string, connectionId: string): Promise<void> {
    await this.store.deleteItem(`CHANNEL#${channelId}`, `SUB#${connectionId}`);
  }

  async listSubscribers(channelId: string): Promise<ChannelSubscriber[]> {
    const rows = await this.store.queryByPk<SubscriberRecord>(`CHANNEL#${channelId}`, 'SUB#');

    return rows.map((r) => ({ channelId, connectionId: r.connectionId, endpoint: r.endpoint }));
  }

  async applyChecksumGuardedState(
    channelId: string,
    nextState: Record<string, unknown>,
    expectedChecksum?: string | null,
  ): Promise<ChecksummedChannelState> {
    const existing = await this.store.getItem<StateRecord>(`CHANNEL#${channelId}`, 'STATE#CURRENT');
    if (existing && expectedChecksum && existing.checksum !== expectedChecksum) {
      throw new ChecksumConflictError(channelId, expectedChecksum, existing.checksum);
    }

    const checksum = computeCanonicalChecksum(nextState);
    const revision = (existing?.revision ?? 0) + 1;
    await this.store.putItem({
      pk: `CHANNEL#${channelId}`,
      sk: 'STATE#CURRENT',
      checksum,
      revision,
      state: nextState,
    });

    return { channelId, checksum, revision, state: nextState };
  }

  async broadcast(
    channelId: string,
    payload: unknown,
    postToClient: (subscriber: ChannelSubscriber, payload: unknown) => Promise<void>,
  ): Promise<ChannelBroadcastReport> {
    const subscribers = await this.listSubscribers(channelId);
    let delivered = 0;
    const prunedConnections: string[] = [];
    const failedConnections: string[] = [];

    await Promise.all(
      subscribers.map(async (sub) => {
        try {
          await postToClient(sub, payload);
          delivered += 1;
        } catch (err: unknown) {
          if (isGoneError(err)) {
            await this.unsubscribe(channelId, sub.connectionId);
            prunedConnections.push(sub.connectionId);
          } else {
            failedConnections.push(sub.connectionId);
          }
        }
      }),
    );

    return { channelId, delivered, prunedConnections, failedConnections };
  }
}
