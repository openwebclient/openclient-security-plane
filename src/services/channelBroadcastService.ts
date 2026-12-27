import type { DynamoDocumentStore, DynamoRecord } from '#src/storage/dynamoClient';
import { computeCanonicalChecksum, isGoneError } from './channelChecksum.ts';
import { ChecksumConflictError } from './checksumConflictError.ts';

export { ChecksumConflictError, computeCanonicalChecksum };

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

function toSubscriber(channelId: string, row: DynamoRecord): ChannelSubscriber | null {
  const connectionId = row['connectionId'];
  const endpoint = row['endpoint'];
  if (typeof connectionId !== 'string' || typeof endpoint !== 'string') return null;

  return { channelId, connectionId, endpoint };
}

function isPlainState(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
    const rows = await this.store.queryByPk(`CHANNEL#${channelId}`, 'SUB#');

    return rows
      .map((row) => toSubscriber(channelId, row))
      .filter((sub): sub is ChannelSubscriber => sub !== null);
  }

  async applyChecksumGuardedState(
    channelId: string,
    nextState: Record<string, unknown>,
    expectedChecksum?: string | null,
  ): Promise<ChecksummedChannelState> {
    const existing = await this.store.getItem(`CHANNEL#${channelId}`, 'STATE#CURRENT');
    const existingChecksum = existing && typeof existing['checksum'] === 'string' ? existing['checksum'] : null;
    if (existingChecksum && expectedChecksum && existingChecksum !== expectedChecksum) {
      throw new ChecksumConflictError(channelId, expectedChecksum, existingChecksum);
    }

    const checksum = computeCanonicalChecksum(nextState);
    const prevRevision = existing && typeof existing['revision'] === 'number' ? existing['revision'] : 0;
    const revision = prevRevision + 1;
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
          await postToClient(sub, isPlainState(payload) ? payload : payload);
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
