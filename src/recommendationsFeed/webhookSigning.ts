import { createHmac, timingSafeEqual } from 'node:crypto';

/** Computes HMAC-SHA256 signature over `${timestampSec}.${body}`. */
export function signWebhookPayload(
  secret: string,
  timestampSec: number,
  body: string,
): string {
  const mac = createHmac('sha256', secret)
    .update(`${timestampSec}.${body}`)
    .digest('hex');
  return `v1=${mac}`;
}

/** Constant-time verification of a webhook HMAC-SHA256 signature. */
export function verifyWebhookSignature(
  secret: string,
  timestampSec: number,
  body: string,
  signatureHeader: string,
): boolean {
  const expected = signWebhookPayload(secret, timestampSec, body);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signatureHeader, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}
