import { createHash } from 'node:crypto';
import { RECOMMENDATIONS_LIMITS } from './constants.ts';
import {
  RECOMMENDATIONS_SCHEMA_VERSION,
  WEBHOOK_DELIVERY_STATUSES,
  type PartnerWebhookDeliveryResult,
  type PartnerWebhookDlqRecord,
  type PartnerWebhookTarget,
  type RecommendationsFeedProjection,
} from './contracts.ts';
import { validateWebhookTarget } from './validation.ts';
import { signWebhookPayload } from './webhookSigning.ts';

/** Transport port for delivering signed partner feed webhooks. */
export interface WebhookTransportRequest {
  readonly url: string;
  readonly body: string;
  readonly headers: Readonly<Record<string, string>>;
}

/** Transport response returned by `WebhookTransport`. */
export interface WebhookTransportResponse {
  readonly statusCode: number;
  readonly errorCode?: string;
}

/** Injectable HTTP transport and sleep ports for deterministic testing. */
export interface WebhookDispatchDeps {
  readonly send: (request: WebhookTransportRequest) => Promise<WebhookTransportResponse>;
  readonly sleep?: (ms: number) => Promise<void>;
}

function isRetryableStatus(statusCode: number): boolean {
  return statusCode === 0 || statusCode === 429 || statusCode >= 500;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Dispatches a projected feed to a partner webhook with HMAC signing,
 * exponential backoff retries, and deterministic DLQ record emission.
 */
export async function dispatchPartnerWebhook(
  target: PartnerWebhookTarget,
  projection: RecommendationsFeedProjection,
  nowEpochSec: number,
  deps: WebhookDispatchDeps,
): Promise<PartnerWebhookDeliveryResult> {
  validateWebhookTarget(target);
  const body = JSON.stringify(projection);
  const payloadSha256 = createHash('sha256').update(body).digest('hex');
  const deliveryId = `dlv_${createHash('sha256')
    .update(`${target.partnerId}:${projection.projectionId}:${nowEpochSec}`)
    .digest('hex')
    .slice(0, 24)}`;

  const maxAttempts = target.maxAttempts ?? RECOMMENDATIONS_LIMITS.defaultWebhookMaxAttempts;
  const baseDelayMs = target.baseDelayMs ?? RECOMMENDATIONS_LIMITS.defaultWebhookBaseDelayMs;
  const sleep = deps.sleep ?? defaultSleep;

  let lastStatusCode = 0;
  let lastErrorCode = 'NETWORK_ERROR';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const signature = signWebhookPayload(target.hmacSecret, nowEpochSec, body);
    try {
      const response = await deps.send({
        url: target.endpointUrl,
        body,
        headers: {
          'content-type': 'application/json',
          'x-openclient-key-id': target.keyId,
          'x-openclient-timestamp': String(nowEpochSec),
          'x-openclient-signature': signature,
          'x-openclient-delivery-id': deliveryId,
        },
      });
      lastStatusCode = response.statusCode;
      lastErrorCode = response.errorCode ?? `HTTP_${response.statusCode}`;

      if (response.statusCode >= 200 && response.statusCode < 300) {
        return {
          deliveryId,
          partnerId: target.partnerId,
          status: WEBHOOK_DELIVERY_STATUSES.DELIVERED,
          attemptCount: attempt,
          statusCode: response.statusCode,
        };
      }

      if (!isRetryableStatus(response.statusCode)) break;
    } catch {
      lastStatusCode = 0;
      lastErrorCode = 'TRANSPORT_EXCEPTION';
    }

    if (attempt < maxAttempts) {
      const delayMs = Math.min(
        RECOMMENDATIONS_LIMITS.maxWebhookBaseDelayMs,
        baseDelayMs * 2 ** (attempt - 1),
      );
      await sleep(delayMs);
    }
  }

  const dlqRecord: PartnerWebhookDlqRecord = {
    schemaVersion: RECOMMENDATIONS_SCHEMA_VERSION,
    deliveryId,
    partnerId: target.partnerId,
    endpointUrl: target.endpointUrl,
    projectionId: projection.projectionId,
    attemptCount: lastStatusCode === 0 || isRetryableStatus(lastStatusCode) ? maxAttempts : 1,
    lastStatusCode,
    lastErrorCode,
    payloadSha256,
    failedAtEpochSec: nowEpochSec,
  };

  return {
    deliveryId,
    partnerId: target.partnerId,
    status: WEBHOOK_DELIVERY_STATUSES.DEAD_LETTERED,
    attemptCount: dlqRecord.attemptCount,
    statusCode: lastStatusCode,
    dlqRecord,
  };
}
