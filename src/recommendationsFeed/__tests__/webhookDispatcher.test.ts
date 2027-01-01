import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeRecommendationsProjection,
  dispatchPartnerWebhook,
  RANKING_VARIANTS,
  signWebhookPayload,
  VARIANT_RANKING_WEIGHTS,
  verifyWebhookSignature,
  WEBHOOK_DELIVERY_STATUSES,
  type PartnerWebhookTarget,
} from '../index.ts';

const SAMPLE_PROJECTION = computeRecommendationsProjection(
  {
    accountId: 'acc-1',
    profileId: 'prof-1',
    nowEpochSec: 1_750_000_000,
    events: [],
    catalog: [
      {
        mediaId: 'm-1',
        title: 'Horizon',
        genres: ['drama'],
        popularityScore: 0.7,
        publishedAtEpochSec: 1_749_990_000,
      },
    ],
  },
  RANKING_VARIANTS.CONTROL_V1,
  'exp-1',
  VARIANT_RANKING_WEIGHTS[RANKING_VARIANTS.CONTROL_V1],
  5,
);

const TARGET: PartnerWebhookTarget = {
  partnerId: 'partner-alpha',
  endpointUrl: 'https://partner.example.com/webhooks/feed',
  hmacSecret: 'partner-hmac-secret-2027-01',
  keyId: 'kid-2027',
  maxAttempts: 3,
  baseDelayMs: 10,
};

describe('webhookDispatcher', () => {
  it('signs and verifies HMAC-SHA256 webhook payloads', () => {
    const sig = signWebhookPayload(TARGET.hmacSecret, 1_750_000_000, '{"ok":true}');
    assert.equal(verifyWebhookSignature(TARGET.hmacSecret, 1_750_000_000, '{"ok":true}', sig), true);
    assert.equal(verifyWebhookSignature(TARGET.hmacSecret, 1_750_000_001, '{"ok":true}', sig), false);
  });

  it('retries transient 503 responses and succeeds on attempt 2', async () => {
    let calls = 0;
    const delays: number[] = [];
    const result = await dispatchPartnerWebhook(TARGET, SAMPLE_PROJECTION, 1_750_000_000, {
      send: async (req) => {
        calls += 1;
        assert.ok(verifyWebhookSignature(TARGET.hmacSecret, 1_750_000_000, req.body, req.headers['x-openclient-signature'] ?? ''));
        return calls === 1 ? { statusCode: 503, errorCode: 'UNAVAILABLE' } : { statusCode: 202 };
      },
      sleep: async (ms) => {
        delays.push(ms);
      },
    });

    assert.equal(result.status, WEBHOOK_DELIVERY_STATUSES.DELIVERED);
    assert.equal(result.attemptCount, 2);
    assert.deepEqual(delays, [10]);
  });

  it('emits DLQ record without secret leakage after retry exhaustion', async () => {
    const result = await dispatchPartnerWebhook(TARGET, SAMPLE_PROJECTION, 1_750_000_000, {
      send: async () => ({ statusCode: 500, errorCode: 'INTERNAL' }),
      sleep: async () => undefined,
    });

    assert.equal(result.status, WEBHOOK_DELIVERY_STATUSES.DEAD_LETTERED);
    assert.equal(result.attemptCount, 3);
    assert.ok(result.dlqRecord);
    assert.equal(result.dlqRecord.lastStatusCode, 500);
    assert.equal(JSON.stringify(result.dlqRecord).includes(TARGET.hmacSecret), false);
  });

  it('does not retry non-retryable 400 client errors', async () => {
    let calls = 0;
    const result = await dispatchPartnerWebhook(TARGET, SAMPLE_PROJECTION, 1_750_000_000, {
      send: async () => {
        calls += 1;
        return { statusCode: 400, errorCode: 'BAD_REQUEST' };
      },
      sleep: async () => undefined,
    });

    assert.equal(calls, 1);
    assert.equal(result.status, WEBHOOK_DELIVERY_STATUSES.DEAD_LETTERED);
    assert.equal(result.attemptCount, 1);
  });
});
