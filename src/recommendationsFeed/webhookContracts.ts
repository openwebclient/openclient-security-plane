import type { WebhookDeliveryStatus } from './contracts.ts';

/** Partner feed webhook target configuration. */
export interface PartnerWebhookTarget {
  readonly partnerId: string;
  readonly endpointUrl: string;
  readonly hmacSecret: string;
  readonly keyId: string;
  readonly maxAttempts?: number;
  readonly baseDelayMs?: number;
}

/** Dead-letter queue record persisted when webhook delivery exhausts retries. */
export interface PartnerWebhookDlqRecord {
  readonly schemaVersion: string;
  readonly deliveryId: string;
  readonly partnerId: string;
  readonly endpointUrl: string;
  readonly projectionId: string;
  readonly attemptCount: number;
  readonly lastStatusCode: number;
  readonly lastErrorCode: string;
  readonly payloadSha256: string;
  readonly failedAtEpochSec: number;
}

/** Outcome of a single partner webhook dispatch. */
export interface PartnerWebhookDeliveryResult {
  readonly deliveryId: string;
  readonly partnerId: string;
  readonly status: WebhookDeliveryStatus;
  readonly attemptCount: number;
  readonly statusCode: number;
  readonly dlqRecord?: PartnerWebhookDlqRecord;
}
